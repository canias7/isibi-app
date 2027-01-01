// CODER'S SCHEDULED PROMPTS, KEPT AND RUN BY CODER'S WORKER (2026-11-23; Claude Code's CronCreate, CronDelete, CronList,
// ScheduleWakeup and RemoteTrigger: container/coder-schedule.mjs has the tools and the times). Gloopy's schedules
// (gloopy-schedules.mjs) are separate and unchanged; this follows their shape.
//
// - A chat's crons and its self-paced loop's wake-up: coder/<uid>/<chat>/crons.json { items, wake, day, runs }, with a small
//   record under coder/cron-due/ saying when its next run is, so the every-minute check reads only those.
// - The owner's cloud scheduled tasks: coder/<uid>/triggers.json { items, day, runs }, with coder/trigger-due/<uid>.json.
//
// A run of a cron or wake-up is a message in its chat (as if the owner sent it), only while the chat is idle (Claude Code:
// "Tasks only fire while Claude Code is running and idle"; no catch-up: one late run, then the next from now). A run of a cloud
// scheduled task opens a new chat on its repository (or one with no repository) and sends its prompt there. Every run is at
// the caps' effort (Low by default). Claude Code's hourly limits (routines.md, owner 2026-11-30): at most `runsPerHour` (100)
// scheduled runs an hour per chat and across the cloud scheduled tasks, past which a run waits until the hour resets; at most
// `runNowPerHour` (30) Run now and API fires an hour for each task, and `accountRunNowPerHour` (100) an hour of each across
// the account, past which the action fails until the hour resets.

import { readCloudLine } from "./coder-cloud.mjs";
import { bucketBlocked } from "./coder-account-scope.mjs";
import { placeShut } from "./team-place.mjs";
import { ghEventMatches, ghFiltersMatch, ghSourceOf } from "../container/coder-schedule.mjs";
import { readConnectors } from "./coder-mcp.mjs";
import { eventTrusted, seesRepo } from "./coder-ghcloud.mjs";
import { queueStart } from "./coder-mentions.mjs";
import { isOwnText, githubOffNow } from "./coder-github.mjs";
import { readJson, updateJson } from "./coder-store.mjs";
import { bodyUpTo } from "./host-cloud.mjs";
import { gate } from "./plan-meter.mjs";
import { readNews } from "./coder-push.mjs";
import { listEnvs, envListOut } from "./coder-environments.mjs";
import { alertAsk, alertsView, alertCount } from "./coder-alerts.mjs";
import { tellAlert } from "./alert-tell.mjs";
import { repoForRun } from "./coder-repo-pick.mjs";
import { checkTrigger, listFilter, newTriggerId, RUNS_PAGE, cronState, cronTool, cronResult } from "../container/coder-schedule.mjs";
import { cleanCron, cleanWake, cleanTrigger, nextCron, cronLimits, cronRunText, zoneOf, triggerView, triggerNext, triggerWhen, cronJob, cronWords, iso, CRON_ID, TRIGGER_ID, HOOK_RX, HOOKS_PER_TRIGGER, RECURRING_DAYS, LOOP_KEEPALIVE_MS } from "../container/coder-schedule.mjs";

export const CRON_DUE = "coder/cron-due/", TRIGGER_DUE = "coder/trigger-due/", TRIGGER_HOOKS = "coder/trigger-hooks/", TRIGGER_GH = "coder/trigger-gh/";
/** Where a repository's GitHub event sources are listed. */
export const ghIndexKey = (repo) => TRIGGER_GH + String(repo).toLowerCase().replace("/", "__") + ".json";
/** A webhook trigger's call: its body at most this big; and at most one call a minute per task. */
export const TRIGGER_HOOK_BODY_MAX = 64 * 1024, TRIGGER_HOOK_GAP_MS = 60 * 1000;
/** A run that has not started this long after its time (the chat busy all along) is skipped, as Gloopy's are. */
export const CRON_LATE_MS = 30 * 60 * 1000;
const cronsKey = (uid, chat) => ["coder", uid, chat, "crons.json"].join("/");
const triggersKey = (uid) => ["coder", uid, "triggers.json"].join("/");
const cronDueKey = (uid, chat) => CRON_DUE + uid + "/" + chat + ".json";
const trigDueKey = (uid) => TRIGGER_DUE + uid + ".json";
const CHAT = /^[A-Za-z0-9_-]{1,80}$/;

async function getJson(bucket, key, fallback) {
  const o = await bucket.get(key);
  if (!o) return fallback;
  try { return JSON.parse(await o.text()); } catch { return fallback; }
}
const putJson = (bucket, key, v) => bucket.put(key, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });
const drop = (bucket, key) => (typeof bucket.delete === "function" ? bucket.delete(key) : null);

/**
 * CLOUD SCHEDULED TASKS ON THE OWNER'S HOST (2026-12-24): for an account Coder's cloud is open to (`deps.cloud`, coder-cloud.mjs)
 * its tasks run again, each as a cloud chat on its own machine: on their time (the host's tick), by Run now, by their web
 * address and on GitHub events. A run writes its chat and its first message down as a job (coder-mentions.mjs queueStart), so
 * with no machine free it waits and starts by itself, once. Everyone else gets the answers below, as before.
 *
 * OLD CLOUD SCHEDULED TASKS ARE STOPPED (owner, 2026-12-05: "stop them", not delete). Coder is local only since 2026-12-03, so
 * a cloud task has no machine to run on. While the Worker says `cloudPaused` (worker.js, always): the every-minute check does
 * not read them (worker.js), a call to a task's web address and a GitHub event start nothing and write nothing, and the
 * page's route refuses whatever would run a task or arm one (run, create, duplicate, turn on, edit, a new web address or
 * token). Reading them, turning one off and the owner's own Delete still work. Nothing stored is changed by the stop.
 */
export const CLOUD_TASKS_STOPPED = "Cloud scheduled tasks no longer run. Use Schedule in the desktop app: its tasks run on this computer.";
export const cloudTasksStopped = () => new Response(JSON.stringify({ error: { message: CLOUD_TASKS_STOPPED }, paused: true }), { status: 503, headers: { "content-type": "application/json", "cache-control": "no-store" } });
/** A chat's crons and wake-up, each checked again. */
export const GH_EVENT_GONE = "GitHub-event tasks are no longer offered: a scheduled task runs on a time (or its web address).";

/**
 * WRITTEN AS WHAT CHANGED (2026-12-25). A run reads the list, opens a chat (GitHub, a computer that wakes: seconds, or a minute) and
 * then writes; a task made, edited, turned off or deleted on the page meanwhile was undone by that. So what is written is the
 * difference since it was read, put onto the list as it is now. `READ`: what each list was when it was read.
 */
const READ = new WeakMap();
const asRead = (d) => { READ.set(d, JSON.stringify(d)); return d; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** One and the same run, written down by two looks at the clock at once: a run opens a chat of its own (unless the task has one), so it is in the history once. 2026-12-31. */
const oneRun = (it, a, b) => !it.chat && a.via === "schedule" && b.via === "schedule" && !!a.chat && a.chat === b.chat && a.result === b.result;
/** Items by id: what `mine` added, changed or removed since `base`, on `now`. */
function onto(base, mine, now) {
  const by = (l) => new Map((l || []).map((x) => [x.id, x])), b = by(base), m = by(mine), n = by(now);
  const one = (x) => {
    const was = b.get(x.id), is = m.get(x.id); if (!was || !is) return x;
    // WHO GAVE IT ITS NEXT TIME (2026-12-31): `moved`, this change did (a person's new time: with it go the next run and, for one that runs once,
    // that it is on); `theirs`, somebody else did meanwhile. The clock only marks a run as begun, and that must not undo a new time or an Off.
    const out = { ...x }, when = (y) => [y.cron, y.once, y.tz], moved = !same(when(was), when(is)), theirs = !same(when(was), when(x)), off = was.enabled !== false && is.enabled === false;
    const goes = (k) => moved && (k === "next" || (Number.isFinite(was.once) && (k === "enabled" || k === "ended")));
    for (const k of new Set([...Object.keys(was), ...Object.keys(is)])) {
      if (same(was[k], is[k]) && !goes(k)) continue;
      if (k === "runs") out.runs = [...(x.runs || []), ...is.runs.filter((r) => ![...(was.runs || []), ...(x.runs || [])].some((y) => same(y, r) || oneRun(x, y, r)))].slice(-50);
      else if (k === "hooks") out.hooks = onto(was.hooks, is.hooks, x.hooks);
      else if ((k === "next" || k === "fire") && !moved && !(off && !theirs) && !same(x[k], was[k])) continue; // (given another time meanwhile, or turned off)
      else if ((k === "enabled" || k === "ended") && !moved && theirs) continue; // (its one run began, and the person gave it a new time meanwhile: it is on for that)
      else if (is[k] === undefined) delete out[k]; else out[k] = is[k];
    }
    if (moved && out.enabled === false) out.next = null;
    return out;
  };
  return [...(now || []).filter((x) => m.has(x.id) || !b.has(x.id)).map(one), ...(mine || []).filter((x) => !b.has(x.id) && !n.has(x.id))];
}
async function writeChanged(bucket, key, data, stored, shape) {
  const base = READ.has(data) ? JSON.parse(READ.get(data)) : null;
  let next = data;
  if (!base) await putJson(bucket, key, shape(data));
  else await updateJson(bucket, key, (raw) => {
    const now = stored(raw); next = { ...now, items: onto(base.items, data.items, now.items) };
    for (const k of new Set([...Object.keys(base), ...Object.keys(data)])) if (k !== "items" && !same(base[k], data[k]) && !(k === "wake" && !same(now.wake, base.wake))) next[k] = data[k];
    return shape(next);
  }, { tries: 10 });
  asRead(data);
  return next;
}
/** When the next one is due, from the list as it is kept now (checked as it was written), and again while somebody else changed it: of two at once the slower wrote its own, a later time or none. 2026-12-31. */
async function noteDue(bucket, key, dueKey, rec, times) {
  for (let i = 0, was = await readJson(bucket, key, null); i < 5; i++) {
    const next = times(was.value).filter(Number.isFinite).reduce((m, t) => (m === null || t < m ? t : m), null);
    if (next === null) await drop(bucket, dueKey); else await putJson(bucket, dueKey, { ...rec, next });
    const now = await readJson(bucket, key, null); if (now.etag === was.etag) return;
    was = now;
  }
}
export const readCrons = async (bucket, uid, chat) => asRead(cronsOf(await getJson(bucket, cronsKey(uid, chat), null)));
function cronsOf(d) {
  return { items: (d && Array.isArray(d.items) ? d.items : []).map(cleanCron).filter(Boolean).slice(0, 50), wake: cleanWake(d && d.wake), hour: d && typeof d.hour === "string" ? d.hour : "", runs: d && Number.isInteger(d.runs) && typeof d.hour === "string" ? d.runs : 0, ...(d && cleanLoopRun(d.loopRun) ? { loopRun: cleanLoopRun(d.loopRun) } : {}), ...(d && Number(d.held) > 0 ? { held: Number(d.held) } : {}) };
}
/** The wake-up whose run is going on (for the loop's keep-alive check-in): its prompt, reason and start, and whether it was the check-in. */
const cleanLoopRun = (x) => { const w = cleanWake(x); return w ? { ...w, ...(x.keepalive === true ? { keepalive: true } : {}) } : null; };
export async function writeCrons(bucket, uid, email, chat, data) {
  await writeChanged(bucket, cronsKey(uid, chat), data, cronsOf, (x) => ({ items: x.items, wake: x.wake, hour: x.hour || "", runs: x.runs || 0, ...(x.loopRun ? { loopRun: x.loopRun } : {}), ...(x.held ? { held: x.held } : {}) }));
  // (An empty list stays as it is: deleting it took along a timer set in that moment. 2026-12-31.)
  await noteDue(bucket, cronsKey(uid, chat), cronDueKey(uid, chat), { uid, email: String(email || ""), chat }, (d) => (d ? [...d.items.map((c) => c.fire ?? c.next), ...(d.wake ? [d.wake.at] : [])] : []));
}
export const readTriggers = async (bucket, uid) => asRead(triggersOf(await getJson(bucket, triggersKey(uid), null)));
function triggersOf(d) {
  return { items: (d && Array.isArray(d.items) ? d.items : []).map((x) => { const t = cleanTrigger(x); return t && Number(x.held) > 0 ? { ...t, held: Number(x.held) } : t; }).filter(Boolean).slice(0, 50), back: d ? d.back === true : true, day: d && typeof d.day === "string" ? d.day : "", runs: d && Number.isInteger(d.runs) ? d.runs : 0 };
}
export async function writeTriggers(bucket, uid, email, data) {
  await writeChanged(bucket, triggersKey(uid), data, triggersOf, (x) => ({ items: x.items, day: x.day, runs: x.runs, ...(x.back === true ? { back: true } : {}) }));
  await noteDue(bucket, triggersKey(uid), trigDueKey(uid), { uid, email: String(email || "") }, (d) => (d ? d.items.filter((t) => t.enabled).map((t) => t.next) : []));
}

/**
 * TASKS FROM BEFORE CLOUD CHATS STOPPED (2026-12-24): they had not run since 2026-12-05, so none starts by itself the day the cloud
 * opens to their account. Once, they are turned off (nothing is deleted); the person turns on the ones they still want.
 */
export async function openTriggers(bucket, uid, email) {
  const t = await readTriggers(bucket, uid);
  if (t.back) return t;
  t.items = t.items.map((x) => (x.enabled ? { ...x, enabled: false, next: null } : x)); t.back = true;
  await writeTriggers(bucket, uid, email, t);
  return t;
}
const triggersFor = (bucket, uid, email, deps) => (deps && deps.cloud ? openTriggers(bucket, uid, email) : readTriggers(bucket, uid));

/**
 * HOW A CLOUD RUN WENT (2026-12-30): a run was kept as started and shown as Done from that moment, though its chat still worked, had broken off
 * or had never begun. One marked `open` is looked up in its chat, at most `per` of each task, and kept once it is known: done, failed with why, or
 * cancelled when it was stopped. The run is over at its first end; what the person writes there later is theirs.
 */
const OPEN_MAX_MS = 3 * 86_400_000;
async function settleRuns(bucket, uid, t, per = 5, only = "") {
  const over = new Map(), look = [];
  for (const it of t.items) if (!only || it.id === only) for (const r of it.runs.filter((x) => x.via !== "rearm").slice(-per)) if (r.open && CHAT.test(String(r.chat || ""))) look.push([it, r]);
  await Promise.all(look.map(async ([it, r]) => {
    const meta = await getJson(bucket, ["coder", uid, r.chat, "meta.json"].join("/"), null), now = Date.now();
    if (meta && (meta.status === "running" || meta.status === "starting" || meta.parked || meta.waiting) && Number(meta.turn) <= 1) return;
    const ev = meta ? await getJson(bucket, ["coder", uid, r.chat, "events.json"].join("/"), []) : [], end = (Array.isArray(ev) ? ev : []).find((e) => e && Number(e.at) >= r.at && ["done", "error", "stopped", "interrupted"].includes(e.type)); // (interrupted: the person's No on its card ended it. 2027-01-01.)
    if (meta && !meta.archived && !end) { if (now - r.at < OPEN_MAX_MS || meta.status === "running") return; }
    const how = !meta || meta.archived ? { result: "cancelled" } : !end ? { result: "failed", why: "It never started." } : end.type === "error" ? { result: "failed", why: String(end.text || "It ended with an error.").replace(/\s+/g, " ").slice(0, 200) } : end.type === "stopped" || end.type === "interrupted" ? { result: "cancelled" } : {};
    const { open, ...rest } = r; over.set(it.id + " " + r.at + " " + r.chat, { ...rest, ...how });
  }));
  if (!over.size) return t;
  const put = (d) => { for (const it of d.items) it.runs = it.runs.map((r) => (r.open && over.get(it.id + " " + r.at + " " + r.chat)) || r); return d; };
  // (Kept when it can be; else it is looked up again the next time.)
  await updateJson(bucket, triggersKey(uid), (raw) => (raw && Array.isArray(raw.items) ? put({ ...raw, items: raw.items.map((x) => ({ ...x, runs: Array.isArray(x.runs) ? x.runs : [] })) }) : undefined)).catch(() => {});
  return asRead(put(t));
}

/** What a Coder turn is sent (the machine's cron_list and remote_trigger read these; it changes them only through its result). */
export async function cronTurnOn(env, bucket, uid, chat, zone = "") {
  const [c, t, alerts] = await Promise.all([readCrons(bucket, uid, chat), readTriggers(bucket, uid).then((x) => settleRuns(bucket, uid, x, 1)), alertCount(env, uid)]), limits = cronLimits(env);
  // (Tasks and alerts share the most there can be: 2026-12-27.)
  return { crons: c.items, wake: c.wake, triggers: t.items, limits: { ...limits, triggerMax: Math.max(1, limits.triggerMax - alerts) }, zone: zoneOf(zone), base: publicBase(env), logs: await runLogs(bucket, uid, t.items), chat: CHAT.test(String(chat || "")) ? chat : "" };
}
export const publicBase = (env) => String((env && env.CODER_PUBLIC_URL) || "https://gofarther.dev").replace(/\/+$/, "");

/** RUN LOGS FOR get_run_log: for each cloud scheduled task's latest 3 runs, its chat in lines (what was asked, said, run). */
export const LOG_LINES = 120, LOG_RUNS = 3;
export async function runLogs(bucket, uid, triggers) {
  const out = {};
  let budget = 200_000;
  for (const t of triggers) for (const r of (t.runs || []).filter((x) => x.chat).slice(-LOG_RUNS)) {
    if (budget <= 0 || !CHAT.test(r.chat)) continue;
    const ev = await getJson(bucket, ["coder", uid, r.chat, "events.json"].join("/"), []);
    const lines = (Array.isArray(ev) ? ev : []).map(logLine).filter(Boolean).slice(-LOG_LINES);
    budget -= lines.reduce((n, l) => n + l.length, 0);
    out[r.chat] = lines;
  }
  return out;
}
const logLine = (e) => {
  if (!e || typeof e !== "object") return "";
  const at = Number.isFinite(e.at) ? new Date(e.at).toISOString().slice(11, 19) + " " : "";
  const cut = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 400);
  if (e.type === "user") return at + "user: " + cut(e.text);
  if (e.type === "text") return at + "assistant: " + cut(e.text);
  if (e.type === "bash") return at + "tool " + cut(e.tool || "bash") + ": " + cut((e.verb ? e.verb + " " : "") + (e.command || ""));
  if (e.type === "note" || e.type === "error") return at + e.type + ": " + cut(e.text || e.error);
  if (e.type === "done" || e.type === "end") return at + "turn ended" + (e.status ? " (" + cut(e.status) + ")" : "");
  return "";
};

/** A changed task's next run: a time that is the same, on a task that was on, keeps the run that comes or waits (2026-12-31: it was gone when only the words changed); else from now. */
function nextOf(was, it, now) {
  const kept = was.enabled && it.enabled && Number.isFinite(was.next) && ["cron", "once", "tz", "noSchedule"].every((k) => was[k] === it[k]);
  it.next = kept ? was.next : triggerNext(it, now); if (kept && was.held) it.held = was.held;
}
/**
 * WHAT A CODER TURN CHANGED (its result: cronAdds, cronRemovals, wakeup, triggerOps), checked again here and kept, within the
 * caps (never as the machine says). `repo`: the chat's repository, for a cloud scheduled task that names none.
 */
export async function applyCronTurn(env, bucket, uid, email, chat, result, repo = "", now = Date.now(), { repoOk = null } = {}) {
  const r = result && typeof result === "object" ? result : {};
  const L = cronLimits(env);
  const adds = Array.isArray(r.cronAdds) ? r.cronAdds.slice(0, L.max) : [], gone = Array.isArray(r.cronRemovals) ? r.cronRemovals.filter((x) => typeof x === "string") : [];
  const ops = Array.isArray(r.triggerOps) ? r.triggerOps.filter((o) => o && typeof o === "object").slice(0, 20) : [];
  const out = { crons: 0, triggers: 0, runs: [] };
  if (CHAT.test(String(chat || "")) && (adds.length || gone.length || r.wakeup !== undefined || r.loopKeepalive === true)) {
    const d = await readCrons(bucket, uid, chat);
    d.items = d.items.filter((c) => !gone.includes(c.id));
    for (const raw of adds) {
      const c = cleanCron(raw);
      if (!c || d.items.length >= L.max || d.items.some((x) => x.id === c.id)) continue;
      // (Its next run, as the Worker reckons it, from when it was asked for: a time that passed while the turn still ran is due now,
      // as one that comes while Coder works. A one-shot went a year on.)
      const next = nextCron(c.cron, Math.min(now, Math.max(c.at || now, now - 86400000)), c.tz);
      if (next === null) continue;
      const kept = cleanCron({ ...c, next, at: now, ...(c.recurring ? { expires: Math.min(Number(c.expires) || Infinity, now + RECURRING_DAYS * 86400000) } : {}) });
      if (kept) d.items.push(kept);
      out.crons++;
    }
    if (r.wakeup && r.wakeup.stop === true) d.wake = null;
    else if (r.wakeup) { const w = cleanWake(r.wakeup); if (w) d.wake = { ...w, at: Math.min(Math.max(w.at, now + 60000), now + 3600000) }; }
    // THE LOOP'S KEEP-ALIVE CHECK-IN (CODER_LOOP_KEEPALIVE; coder-schedule.mjs loopQuiet): a wake-up's run that scheduled nothing
    // gets one more iteration about 20 minutes later, once: a check-in that again schedules nothing ends the loop.
    else if (r.loopKeepalive === true && d.loopRun && d.loopRun.keepalive !== true && !d.wake) d.wake = { prompt: d.loopRun.prompt, reason: "keep-alive check-in: the last iteration scheduled nothing", at: now + LOOP_KEEPALIVE_MS, ...(Number.isFinite(d.loopRun.started) ? { started: d.loopRun.started } : {}), keepalive: true };
    delete d.loopRun;
    await writeCrons(bucket, uid, email, chat, d);
  }
  if (ops.length) {
    const t = await readTriggers(bucket, uid), alerts = ops.some((o) => o.op === "create") ? await alertCount(env, uid) : 0;
    for (const o of ops) {
      const id = String(o.id || "");
      if (!TRIGGER_ID.test(id)) continue;
      if (o.op === "create") {
        if (t.items.length + alerts >= L.triggerMax || t.items.some((x) => x.id === id)) continue;
        // (The machine names its repository, "" for none; the chat's own only when it sent none at all.)
        const it = cleanTrigger({ ...o.trigger, repo: o.trigger && typeof o.trigger.repo === "string" ? o.trigger.repo : repo, id, at: now, runs: [], hooks: [] });
        if (!it) continue;
        it.next = triggerNext(it, now);
        t.items.push(it); out.triggers++;
      } else if (o.op === "update") {
        const i = t.items.findIndex((x) => x.id === id);
        if (i < 0) continue;
        // (The machine sends the whole task as checked: what it leaves out, such as a one-shot time after a cron, is gone.)
        if (rearmBlocked(t, t.items[i], o.trigger, L, now)) continue;
        const it = cleanTrigger({ ...t.items[i], noSchedule: undefined, once: undefined, chat: undefined, initiation: undefined, ended: undefined, connectors: undefined, env: undefined, model: undefined, ...(o.trigger || {}), id, at: t.items[i].at, runs: t.items[i].runs, hooks: t.items[i].hooks });
        if (!it) continue;
        nextOf(t.items[i], it, now);
        t.items[i] = it; out.triggers++;
      } else if (o.op === "hook") {
        // A WEBHOOK TRIGGER (create_webhook_trigger): an inbound address; its secret is made by the owner on the page.
        const it = t.items.find((x) => x.id === id), hook = String(o.hook || "");
        if (!it || !HOOK_RX.test(hook) || it.hooks.length >= HOOKS_PER_TRIGGER || it.hooks.some((h) => h.id === hook)) continue;
        const gh = o.source === "github" ? ghSourceOf(o) : null;
        const src = gh && gh.source === "github" ? { id: hook, at: now, ...gh } : null;
        if (o.source === "github" && !src) continue;
        // (ONLY A REPOSITORY THE PERSON'S OWN GITHUB LOGIN SEES: another's news must never reach them. `checked` is what the news asks for.)
        const checked = !!src && typeof repoOk === "function" && (await repoOk(src.repo).catch(() => false)) === true;
        if (src && typeof repoOk === "function" && !checked) continue;
        it.hooks.push(src || { id: hook, at: now });
        await putJson(bucket, TRIGGER_HOOKS + hook + ".json", { uid, email: String(email || ""), trigger: id, hash: "", ...(src ? { source: "github", repo: src.repo } : {}) });
        // (A GitHub event source: listed under its repository, for Coder's GitHub App webhook to find: githubTriggerEvent.)
        if (src) { const k = ghIndexKey(src.repo); const list = await getJson(bucket, k, []); await putJson(bucket, k, [...(Array.isArray(list) ? list : []).filter((x) => x && x.hook !== hook), { uid, email: String(email || ""), trigger: id, hook, ...(checked ? { checked: true } : {}) }].slice(-200)); }
        out.triggers++;
      } else if (o.op === "delete") {
        const it = t.items.find((x) => x.id === id);
        if (!it) continue;
        await dropTriggerHooks(bucket, it);
        t.items = t.items.filter((x) => x !== it); out.triggers++;
      } else if (o.op === "run" && t.items.some((x) => x.id === id)) out.runs.push({ id, text: givenText(o.text) });
    }
    await writeTriggers(bucket, uid, email, t);
  }
  return out;
}

/** A chat's scheduled runs this hour (UTC): the count starts again each hour. */
const hourCount = (d, now) => { const h = new Date(now).toISOString().slice(0, 13); if (d.hour !== h) { d.hour = h; d.runs = 0; } };
const HOUR_MS = 3_600_000;
/** Runs of these tasks in the last hour that started (or tried to), by how they started. */
export const runsLastHour = (items, now, vias) => (items || []).reduce((n, x) => n + (x.runs || []).filter((r) => now - r.at < HOUR_MS && r.result !== "skipped" && vias.includes(r.via || "schedule")).length, 0);
/**
 * WHY A RUN NOW OR AN API FIRE CAN'T START (routines.md: "Run now, API fires, and setting a one-off task to run again | 30 per
 * hour | Each scheduled task, one count shared by all three | The action fails until the limit resets"; "Run now ... | 100 per
 * hour | Your account"; "API fires | 100 per hour | Your account, counted separately from Run now"), or "".
 */
export function runNowBlocked(t, it, via, L, now) {
  if (runsLastHour([it], now, ["run", "webhook", "rearm"]) >= L.runNowPerHour) return "“" + it.name + "” already had " + L.runNowPerHour + " Run now and API fires in the last hour, the most an hour; try again later.";
  if ((via === "run" || via === "rearm") && runsLastHour(t.items, now, ["run", "rearm"]) >= L.accountRunNowPerHour) return "Your scheduled tasks already had " + L.accountRunNowPerHour + " Run now runs in the last hour, the most an hour; try again later.";
  if (via === "webhook" && runsLastHour(t.items, now, ["webhook"]) >= L.accountRunNowPerHour) return "Your scheduled tasks already had " + L.accountRunNowPerHour + " API fires in the last hour, the most an hour; try again later.";
  return "";
}
/**
 * SETTING A ONE-OFF TASK TO RUN AGAIN (routines.md, Usage and limits: "Run now, API fires, and setting a one-off task to run
 * again | 30 per hour | Each scheduled task, one count shared by all three"; "Run now and setting a one-off task to run again |
 * 100 per hour | Your account"): an ended one-shot given a new time. Past the limit it fails (returns why; "" when allowed);
 * allowed, it is counted as a run row via "rearm" (left out of History and last_run).
 */
export function rearmBlocked(t, old, next, L, now) {
  if (!old || !old.ended || !next || !Number.isFinite(next.once) || next.ended) return "";
  const why = runNowBlocked(t, old, "rearm", L, now);
  if (!why) old.runs = [...(old.runs || []), { at: now, result: "rearmed", via: "rearm" }].slice(-50);
  return why;
}
/**
 * A RUN'S HISTORY WORD (routines.md: "Cancelled: the run didn't fail, and its session was archived. If you archive the session
 * of a run that succeeded, the run changes to Cancelled"): a run that started whose chat the owner has since archived or deleted.
 */
export async function runStatus(bucket, uid, r) {
  const row = { ...runRow(r), ...(r.open ? { now: true } : {}) };
  if (row.status === "SUCCEEDED" && r.chat) { const m = await getJson(bucket, ["coder", uid, r.chat, "meta.json"].join("/"), null); if (!m || m.archived) row.status = "CANCELLED"; }
  return row;
}
/**
 * THE WARNING UNDER HISTORY (routines.md, "Warnings under History": "This didn't run" followed by the run's time ...; "The last
 * run failed."; "The warning clears once a later run starts"): from the task's last run, or null.
 */
export function historyWarning(it) {
  if (it.ended === "github_disconnected") return "GitHub was disconnected for 72 hours, so this task turned off. Reconnect GitHub, then turn it back on.";
  if (Number.isFinite(it.ghOff)) return "GitHub is disconnected. Reconnect GitHub; this task turns off after 72 hours.";
  const r = (it.runs || []).filter((x) => x.via !== "rearm").at(-1);
  if (!r || r.result === "started" || r.result === "cancelled") return null;
  if (r.result === "skipped") return ("This didn't run " + new Date(r.at).toISOString() + ". " + (r.why || "")).trim();
  return "The last run failed." + (r.why ? " " + r.why : "");
}
/** How long a task's runs skip for a disconnected GitHub before it turns off (routines.md: "for up to 72 hours"). */
/** A task's runs, counted (the Schedule page's Runs box): of the runs kept (the latest 50), how many started and how many failed. */
export function runCounts(it) {
  const r = (it.runs || []).filter((x) => x.via !== "rearm");
  return { total: r.length, succeeded: r.filter((x) => x.result === "started").length, failed: r.filter((x) => x.result === "failed").length };
}
export const GITHUB_OFF_MS = 72 * 3_600_000;
const listKeys = async (bucket, prefix) => {
  const keys = [];
  let cursor;
  do { const page = await bucket.list({ prefix, cursor }); for (const o of page.objects || []) keys.push(o.key); cursor = page.truncated ? page.cursor : undefined; } while (cursor);
  return keys;
};
// (Put onto the chat as it is at that moment: a message being written there was lost to it. 2026-12-31.)
const note = (bucket, uid, chat, text, now) => updateJson(bucket, ["coder", uid, chat, "events.json"].join("/"), (ev) => [...(Array.isArray(ev) ? ev : []), { at: now, type: "note", text }].slice(-4000), { tries: 10 });

/**
 * EVERY MINUTE (worker.js): each chat with a cron or wake-up due gets its earliest due one, as a message from the owner's app
 * (deps.coder, as the owner, like Gloopy's schedules), at the caps' effort; each owner's due cloud scheduled task opens a new
 * chat. One run per chat (and per owner's cloud tasks) per minute.
 */
export async function runCoderCrons(env, deps, now = Date.now()) {
  const bucket = env.CODER_BUCKET;
  const L = cronLimits(env);
  const out = { started: 0, waiting: 0, skipped: 0, triggers: 0 };
  // (ONE ACCOUNT'S FILES THAT CAN'T BE READ, 2026-12-31: its turn comes again in a minute, and the others' goes on now.)
  const each = async (prefix, f) => { for (const key of await listKeys(bucket, prefix)) await f(key).catch((e) => console.log("coder clock: " + String((e && e.message) || e).slice(0, 160))); };
  await each(CRON_DUE, async (key) => {
    const rec = await getJson(bucket, key, null);
    // (`deps.only`: whose; `deps.triggers: false`: the chats' own prompts, never a cloud scheduled task. src/coder-cloud.mjs.)
    if (typeof deps.only === "function" && !deps.only(rec || {})) return;
    if (!rec || typeof rec.uid !== "string" || !CHAT.test(String(rec.chat || ""))) { await drop(bucket, key); return; }
    if (!(Number(rec.next) <= now)) return;
    const r = await runCronDue(env, bucket, deps, rec, L, now).catch(() => "error");
    if (r in out) out[r]++;
  });
  if (deps.triggers !== false) await each(TRIGGER_DUE, async (key) => {
    const rec = await getJson(bucket, key, null);
    if (!rec || typeof rec.uid !== "string") { await drop(bucket, key); return; }
    if (typeof deps.only === "function" && !deps.only(rec)) return;
    if (!(Number(rec.next) <= now)) return;
    const t = await triggersFor(bucket, rec.uid, rec.email, deps);
    const due = t.items.filter((x) => x.enabled && x.next !== null && x.next <= now).sort((a, b) => a.next - b.next)[0];
    if (due) { const last = () => (due.runs || []).filter((r) => r.via !== "rearm").at(-1), was = last(); await startTrigger(env, bucket, deps, rec, t, due, L, now).catch(() => null); out.triggers++; if (last() !== was) await tellNotRun(env, rec, due, last(), was, deps, now).catch(() => {}); }
    else await writeTriggers(bucket, rec.uid, rec.email, t);
  });
  return out;
}

/** A run nobody was there to see fail (2026-12-30): it made no chat, so no notification of a chat's said so. Told once, until the reason is another. */
async function tellNotRun(env, rec, it, run, was, deps, now) {
  if (!run || run.chat || !run.why || it.held || !["failed", "skipped"].includes(run.result) || (was && !was.chat && was.why === run.why)) return;
  await tellAlert(env, rec.uid, { id: "notrun-" + it.id + "-" + run.at, title: "“" + it.name + "” did not run", body: run.why[0].toUpperCase() + run.why.slice(1) + (/[.!?]$/.test(run.why) ? "" : ".") }, { now, ...(deps.fetchFn ? { fetchFn: deps.fetchFn } : {}) });
}

/**
 * A BLOCKED ACCOUNT IS ABOUT TO BE OPENED AGAIN (2026-12-29, admin-door.mjs): what came due while it was blocked does not all start at once. A repeating
 * one goes on from its next time; one meant to run once is over, and its history or chat says so; a loop's wake-up comes, a few minutes apart.
 */
export async function skipMissed(bucket, uid, now = Date.now(), why = "The account was blocked") {
  let n = 0, loops = 0;
  const rec = await getJson(bucket, trigDueKey(uid), null);
  if (rec && Number(rec.next) <= now) {
    const t = await readTriggers(bucket, uid);
    for (const it of t.items) {
      if (!it.enabled || !Number.isFinite(it.next) || it.next > now) continue;
      n++; it.runs = [...(it.runs || []), { at: now, result: "skipped", via: "schedule", why }].slice(-50); delete it.held;
      if (Number.isFinite(it.once)) { it.enabled = false; it.next = null; } else it.next = triggerNext(it, now);
    }
    await writeTriggers(bucket, uid, rec.email, t);
  }
  for (const key of await listKeys(bucket, CRON_DUE + uid + "/")) {
    const r = await getJson(bucket, key, null);
    if (!r || !CHAT.test(String(r.chat || "")) || !(Number(r.next) <= now)) continue;
    const d = await readCrons(bucket, uid, r.chat), late = d.items.filter((c) => (c.fire ?? c.next) <= now);
    for (const c of late) {
      const next = nextCron(c.cron, Math.max(now, c.next), c.tz), over = !c.recurring || next === null || (Number.isFinite(c.expires) && now >= c.expires);
      n++;
      if (over) { d.items = d.items.filter((x) => x !== c); await note(bucket, uid, r.chat, "Skipped scheduled task " + c.id + ": " + why[0].toLowerCase() + why.slice(1) + ".", now); }
      else { delete c.fire; c.next = next; Object.assign(c, cleanCron(c) || {}); }
    }
    if (d.wake && d.wake.at <= now) { n++; d.wake = { ...d.wake, at: now + 5 * 60_000 * ++loops }; }
    await writeCrons(bucket, uid, r.email, r.chat, d);
  }
  return n;
}

/**
 * SOMEBODY IS BACK IN A TEAM THEY HAD LEFT (team-back.mjs): their tasks are turned off, to turn on again. A chat's repeating prompts have no switch,
 * so they are over, and the chat says so.
 */
export async function turnTasksOff(bucket, uid, email, now = Date.now()) {
  const t = await readTriggers(bucket, uid);
  if (t.items.some((x) => x.enabled)) { for (const x of t.items) if (x.enabled) { x.enabled = false; x.next = null; delete x.held; } await writeTriggers(bucket, uid, email, t); }
  for (const key of await listKeys(bucket, "coder/" + uid + "/")) {
    const chat = key.endsWith("/crons.json") ? key.split("/")[2] : ""; if (!CHAT.test(chat) || key !== cronsKey(uid, chat)) continue;
    const d = await readCrons(bucket, uid, chat); if (!d.items.length && !d.wake) continue;
    d.items = []; d.wake = null; delete d.loopRun;
    await writeCrons(bucket, uid, email, chat, d);
    await note(bucket, uid, chat, "This chat’s scheduled prompts ended when you left the team. Ask for them again to go on.", now);
  }
}

/** A run's own id, the same each time it is sent: a tick cut off after its start and before its note never starts it twice (2026-12-29). */
const runMid = (due) => ("run-" + (due.kind === "wake" ? "wake" : String(due.it.id || "")).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 30) + "-" + Number(due.at).toString(36)).slice(0, 64);

async function runCronDue(env, bucket, deps, rec, L, now) {
  const d = await readCrons(bucket, rec.uid, rec.chat);
  const cands = [...d.items.filter((c) => (c.fire ?? c.next) <= now).map((c) => ({ kind: "cron", it: c, at: c.fire ?? c.next })), ...(d.wake && d.wake.at <= now ? [{ kind: "wake", it: d.wake, at: d.wake.at }] : [])].sort((a, b) => a.at - b.at);
  const due = cands[0];
  if (!due) { await writeCrons(bucket, rec.uid, rec.email, rec.chat, d); return "none"; }
  // (`held`: since when one of them waits for the plan's limit. What waited was stopped meanwhile: this one is a new wait, said again. 2027-01-01.)
  if (due.at > d.held) delete d.held;
  // Its next time, or gone: a one-shot cron and a wake-up after one run; a recurring cron after its final run past its 30 days.
  const onward = () => {
    if (due.kind === "wake") { d.wake = null; return; }
    // (From its cron time or now, whichever is later: a run that starts early, as "*/5" does, isn't run twice.)
    const c = due.it, next = nextCron(c.cron, Math.max(now, c.next), c.tz);
    if (!c.recurring || next === null || (Number.isFinite(c.expires) && now >= c.expires)) d.items = d.items.filter((x) => x !== c);
    else { c.next = next; Object.assign(c, cleanCron(c) || {}); }
  };
  const what = due.kind === "wake" ? "the loop's wake-up" : "scheduled task " + due.it.id;
  const skip = async (why) => { onward(); await note(bucket, rec.uid, rec.chat, "Skipped " + what + ": " + why, now).catch(() => {}); await writeCrons(bucket, rec.uid, rec.email, rec.chat, d); return "skipped"; };
  // (Claude Code's limit, routines.md: "Scheduled runs ... | 100 per hour | ... | The run waits until the limit resets".)
  hourCount(d, now);
  if (d.runs >= L.runsPerHour) { await writeCrons(bucket, rec.uid, rec.email, rec.chat, d); return "waiting"; }
  const meta = await getJson(bucket, ["coder", rec.uid, rec.chat, "meta.json"].join("/"), null);
  if (!meta) { await drop(bucket, cronsKey(rec.uid, rec.chat)); await drop(bucket, cronDueKey(rec.uid, rec.chat)); return "skipped"; }
  // (AN ARCHIVED CHAT RUNS NOTHING, 2026-12-24: a repeating prompt moves on to its next time quietly and runs again once the chat
  // is unarchived; one meant to run once is over, and the chat says so.)
  if (meta.archived) { if (due.kind === "cron" && due.it.recurring) { onward(); await writeCrons(bucket, rec.uid, rec.email, rec.chat, d); return "skipped"; } return skip("this chat was archived."); }
  // Only while the chat is idle (and not waiting on a card): else it waits however long the turn takes, and then fires ONCE
  // (scheduled-tasks.md#limitations: "No catch-up for missed fires. If a task's scheduled time passes while Claude is busy on
  // a long-running request, it fires once when Claude becomes idle, not once per missed interval"; onward() moves a recurring
  // one to its first time after now). CRON_LATE_MS is only for a run that could not start.
  const busy = meta.status === "running" || meta.status === "starting" || !!meta.parked;
  if (busy) return "waiting";
  // (ON THE OWNER'S HOST, 2026-12-29: a run before it still waits in this chat for a machine. One goes out then, not one for each time.)
  // (Only while the chat is in the line: what a Stop left in its queue holds no schedule up.)
  if (deps.cloud && (await readCloudLine(bucket, rec.uid)).some((x) => x.id === rec.chat)) { const q = await getJson(bucket, ["coder", rec.uid, rec.chat, "queue.json"].join("/"), []); if (Array.isArray(q) && q.length) return "waiting"; }
  const res = await deps.coder(new Request("https://gofarther.dev/api/coder/projects/" + rec.chat + "/message", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: cronRunText(due.kind, due.it), effort: L.effort, mid: runMid(due) }) }), { id: rec.uid, email: rec.email }).catch(() => null);
  if (res && res.status === 200) { d.runs++; if (due.kind === "wake") d.loopRun = { ...due.it }; else delete d.loopRun; delete d.held; onward(); await writeCrons(bucket, rec.uid, rec.email, rec.chat, d); return "started"; }
  // THE PLAN'S LIMIT (2026-12-25, plan-meter.mjs): it waits, said once, and runs once when there is room again.
  if (res && res.status === 402) {
    if (!d.held) { d.held = now; const x = await res.json().catch(() => ({})); await note(bucket, rec.uid, rec.chat, "Paused " + what + ": " + String(x.error || "") + " It runs as soon as it can.", now).catch(() => {}); await writeCrons(bucket, rec.uid, rec.email, rec.chat, d); }
    return "waiting";
  }
  return !d.held && now - due.at > CRON_LATE_MS ? skip("its run could not start.") : "waiting";
}

/** A cloud scheduled task's run: a new chat on its repository, its prompt sent there (one late run, then the next from now). */
export async function startTrigger(env, bucket, deps, rec, t, due, L = cronLimits(env), now = Date.now(), manual = false, given = null) {
  const via = given && given.via ? given.via : manual ? "run" : "schedule";
  const viaWords = via === "webhook" ? "a call to its web address" : via === "github" ? "a GitHub event" + (given && given.event ? " (" + given.event + ")" : "") : "started by hand";
  const log = (result, extra = {}) => { due.runs = [...(due.runs || []), { at: now, result, via, ...extra }].slice(-50); };
  // CLAUDE CODE'S HOURLY LIMITS (routines.md): a scheduled run past 100 an hour waits until the hour resets (it stays due); a
  // Run now or an API fire past its limit fails.
  if (!manual && runsLastHour(t.items, now, ["schedule"]) >= L.runsPerHour) { await writeTriggers(bucket, rec.uid, rec.email, t); return null; }
  if (manual && (via === "run" || via === "webhook")) { const why = runNowBlocked(t, due, via, L, now); if (why) { log("skipped", { why }); await writeTriggers(bucket, rec.uid, rec.email, t); return null; } }
  // THE PLAN'S LIMIT (2026-12-25, plan-meter.mjs): a scheduled run waits (it stays due, said once in its history) and runs when
  // there is room again; one started by hand, a web address or GitHub is not run, and its history says why.
  const full = await gate(env, rec.uid, rec.email);
  if (full) {
    const why = String((await full.json().catch(() => ({}))).error || "").slice(0, 200);
    if (manual || !due.held) log("skipped", { why: manual ? why : "Waiting. " + why });
    if (!manual) due.held = now;
    await writeTriggers(bucket, rec.uid, rec.email, t);
    return null;
  }
  delete due.held;
  // (THIS RUN'S OWN NAME, 2026-12-30, the same each time it is tried: a tick cut off before the run was written down opened a second chat for it.)
  const once = manual ? "" : ("sched-" + due.id + "-" + Number(due.next).toString(36)).slice(0, 64);
  // A ONE-SHOT (run_once_at) runs once, then is off for good: ended_reason "run_once_fired", as the remote tools' own.
  if (!manual && Number.isFinite(due.once)) { due.enabled = false; due.ended = "run_once_fired"; due.next = null; }
  else if (!manual) due.next = triggerNext(due, now);
  const user = { id: rec.uid, email: rec.email };
  const call = (path, body) => deps.coder(new Request("https://gofarther.dev/api/coder/" + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), user).then(async (r) => ({ status: r.status, data: await r.json().catch(() => ({})) }));
  // PERSISTENT_SESSION_ID: the run is a message in that chat (it must still be one of the owner's), not a new chat.
  // (A task with no repository: a chat with none, routines.md's "scheduled task for claude.ai chat".)
  // ITS CLOUD ENVIRONMENT (routines.md: "The last run didn't start because its environment couldn't be found or used"; an
  // archived one reads "Unavailable environment"): a new chat a run opens uses the task's environment.
  if (!due.chat && due.env) {
    const e = (await listEnvs(bucket, rec.uid).catch(() => [])).find((x) => x.id === due.env);
    if (!e || e.archived) { log("failed", { why: "its environment couldn't be found or used" }); await writeTriggers(bucket, rec.uid, rec.email, t); return null; }
  }
  // (Its mode, 2026-12-27: Auto only where the person has it on, and never where a stranger may have written what starts it. One that never said it: Manual.)
  const envAsk = { ...(due.env ? { envId: due.env } : {}), ...(due.mode ? { mode: due.mode, modePicked: true } : {}) }, autoAsk = { ...(deps.cloud ? { auto: "schedule" } : {}), ...(once ? { cid: once } : {}) };
  // GITHUB TICKED AND NO REPOSITORY PICKED (2026-12-27): the event's own, or the one its words name among the person's (coder-repo-pick.mjs).
  // ITS CONNECTORS (routines.md, "Remove any the task doesn't need"): a new chat it opens has only the task's on. (One that can't be held to them
  // now is not started, and its history says so: it went on with every connector. 2026-12-29.)
  const held = !due.chat && Array.isArray(due.connectors), notHeld = async (more = {}) => { log("failed", { ...more, why: "its connectors could not be limited to the ones picked for it, so it was not started" }); await writeTriggers(bucket, rec.uid, rec.email, t); return null; };
  const off = held ? await threeTimes(() => connectorsBut(bucket, rec.uid, due.connectors)) : [];
  if (!off) return notHeld();
  const got = due.chat || due.repo || due.gh !== true ? { repo: due.repo || "", note: "" } : given && given.repo ? { repo: given.repo, note: "" } : await repoForRun(env, { uid: rec.uid, email: rec.email }, due.prompt, { fetchFn: deps.fetchFn || fetch, now });
  const made = due.chat ? { status: 200, data: { project: { id: due.chat } } } : await call("projects", got.repo ? { repo: got.repo, ...envAsk, ...autoAsk } : { noRepo: true, scheduled: true, ...envAsk, ...autoAsk }).catch(() => ({ status: 0, data: {} }));
  if (due.chat && !(await getJson(bucket, ["coder", rec.uid, due.chat, "meta.json"].join("/"), null))) { log("failed", { why: "its chat " + due.chat + " is gone" }); await writeTriggers(bucket, rec.uid, rec.email, t); return null; }
  // GITHUB DISCONNECTED (routines.md: "If your GitHub connection is missing or expired when a run is due, the scheduled task
  // skips runs until you reconnect, for up to 72 hours. Reconnect GitHub within that window and the task resumes on its own.
  // After 72 hours without a connection, the task turns off"): only a task that opens a chat on a repository needs GitHub.
  if (!due.chat && due.repo) {
    if (made.data && made.data.github_disconnected === true) {
      if (!Number.isFinite(due.ghOff)) due.ghOff = now;
      if (now - due.ghOff >= GITHUB_OFF_MS) { due.enabled = false; due.ended = "github_disconnected"; due.next = null; log("skipped", { why: "GitHub is disconnected; the task turned off after 72 hours" }); }
      else log("skipped", { why: "GitHub is disconnected" });
      await writeTriggers(bucket, rec.uid, rec.email, t);
      return null;
    }
    if (made.status === 200) delete due.ghOff;
  }
  const chat = made.status === 200 && made.data && made.data.project ? String(made.data.project.id || "") : "";
  if (!chat) { log("failed", { why: String((made.data && made.data.error) || "the chat could not be opened").slice(0, 200) }); await writeTriggers(bucket, rec.uid, rec.email, t); return null; }
  if (held && !(await threeTimes(() => limitChatConnectors(bucket, rec.uid, chat, due.connectors, off).then(() => true)))) return notHeld({ chat });
  // (Its notification, for one that says whether it has any: as an alert's, alert-tell.mjs. One from before says nothing, and keeps what every chat tells.)
  const al = typeof due.notifyOn === "boolean" ? { alert: { id: "r" + crypto.randomUUID().replace(/-/g, "").slice(0, 16), name: due.name, on: due.notifyOn, words: due.notify || "", asked: due.prompt } } : {};
  const said = { text: cronRunText("trigger", due, via === "schedule" ? "" : { via: viaWords, text: (given && given.text) || "" }) + (got.note ? "\n\n(" + got.note + ")" : "") + (al.alert ? "\n\n(The app sends the owner's notification about this run by itself. Don't use notify for it.)" : ""), effort: due.effort || L.effort, ...(due.model ? { model: due.model } : {}), ...al };
  // ON THE OWNER'S HOST the message is a job of its own (deps.cloud): kept until there is a machine, started once. A run whose
  // event text a stranger may have written is held as every job from GitHub is (`fromGithub`: no connectors, variables or memory).
  if (deps.cloud) {
    await queueStart(bucket, { uid: rec.uid, email: rec.email, id: chat, repo: got.repo, number: null, login: "", installation: null, ackId: null, title: due.name, task: due.id }, { ...said, ...(given && given.untrusted === true ? { fromGithub: true, long: true, shown: "Scheduled task: " + due.name } : {}) }, now, once);
    log("started", { chat, open: true });
    await writeTriggers(bucket, rec.uid, rec.email, t);
    return chat;
  }
  const sent = await call("projects/" + chat + "/message", once ? { ...said, mid: once } : said).catch(() => ({ status: 0 }));
  log(sent.status === 200 ? "started" : "failed", { chat });
  await writeTriggers(bucket, rec.uid, rec.email, t);
  return sent.status === 200 ? chat : null;
}

/** `f`'s answer, tried three times; null when it never came. */
const threeTimes = async (f) => { for (let i = 0; i < 3; i++) { if (i) await new Promise((ok) => setTimeout(ok, 300 * i)); try { return await f(); } catch { /* once more */ } } return null; };
/** The account's connectors that are not in a task's list (by name, or id): their ids. */
async function connectorsBut(bucket, uid, names) {
  const want = new Set((names || []).map((n) => String(n).toLowerCase()));
  return (await readConnectors(bucket, uid)).filter((c) => c && !want.has(String(c.name || "").toLowerCase()) && !want.has(String(c.id).toLowerCase())).map((c) => c.id);
}
/** A new chat's connectors limited to a task's list: the others go in the chat's own connectorsOff. Throws when it could not be done. */
export async function limitChatConnectors(bucket, uid, chat, names, off = null) {
  const k = ["coder", uid, chat, "meta.json"].join("/"), but = off || (await connectorsBut(bucket, uid, names)), meta = await getJson(bucket, k, null);
  if (!meta) throw new Error("the chat's record could not be read");
  meta.connectorsOff = but;
  await putJson(bucket, k, meta);
}

/** A deleted task's event sources: its web addresses' records and its GitHub sources' entries in their repository's list. */
async function dropTriggerHooks(bucket, it) {
  for (const h of it.hooks || []) {
    await drop(bucket, TRIGGER_HOOKS + h.id + ".json");
    if (h.source === "github" && h.repo) { const k = ghIndexKey(h.repo); const list = await getJson(bucket, k, []); if (Array.isArray(list)) await putJson(bucket, k, list.filter((x) => x && x.hook !== h.id)); }
  }
}

/** Runs remote_trigger asked for with action "run", after the turn is saved. */
export async function runTriggersNow(env, bucket, deps, uid, email, ids, now = Date.now()) {
  for (const r of (Array.isArray(ids) ? ids : []).slice(0, 3)) {
    const id = typeof r === "string" ? r : r && r.id;
    const t = await triggersFor(bucket, uid, email, deps);
    const it = t.items.find((x) => x.id === id);
    if (it) await startTrigger(env, bucket, deps, { uid, email }, t, it, cronLimits(env), now, true, { via: "run", text: (r && r.text) || "" }).catch(() => null);
  }
}

const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s))))].map((b) => b.toString(16).padStart(2, "0")).join("");
const sameHex = (a, b) => { a = String(a); b = String(b); if (!a || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
/** One run as the page's History shows it (routines.md: Succeeded, Failed; Coder also has Skipped, for its daily cap). */
export const runRow = (r) => ({ started_at: new Date(r.at).toISOString(), status: r.result === "failed" ? "FAILED" : r.result === "skipped" ? "SKIPPED" : r.result === "cancelled" ? "CANCELLED" : "SUCCEEDED", trigger: r.via || "schedule", ...(r.chat ? { session_id: r.chat } : {}), ...(r.why ? { why: r.why } : {}) });
const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/**
 * A CALL TO A CLOUD SCHEDULED TASK'S WEB ADDRESS (create_webhook_trigger; Claude Code's API trigger, "/fire"): POST with
 * Authorization: Bearer <token> and an optional JSON body { text }, handed to the run as a literal string. It starts a run
 * as a scheduled one does: a new chat, at the task's effort, within its 30 an hour (runNowBlocked); at most one a minute a task.
 */
/** The text given with a run: whole up to 4,000 characters; past it, the run is told that it was cut. */
const givenText = (t) => typeof t !== "string" ? "" : t.length > 4000 ? t.slice(0, 4000) + "\n… (cut here: " + t.length.toLocaleString("en-US") + " characters in all)" : t;
export async function triggerHookCall(request, env, deps, hook, now = Date.now()) {
  const bucket = env.CODER_BUCKET;
  const no = (status, message) => reply({ error: { message } }, status);
  if (!HOOK_RX.test(String(hook || ""))) return no(404, "There is no scheduled task at this address.");
  const rec = await getJson(bucket, TRIGGER_HOOKS + hook + ".json", null);
  const shut = rec && typeof rec.uid === "string" && /^[\w-]{1,100}$/.test(rec.uid) ? await placeShut(env, rec.uid) : true;
  // (Not 404 for a blocked account: whoever calls would take the address for gone, and it works again once the account is opened.)
  if (shut) return shut === "blocked" ? no(403, "This scheduled task is not taking calls right now.") : no(404, "There is no scheduled task at this address.");
  // (`deps.cloud`: the task's account must still be one the cloud is open to.)
  if (deps.cloud && !deps.cloud.allowed({ email: rec.email })) return cloudTasksStopped();
  // (Read only as far as its limit: nobody has shown the token yet.)
  const sent = await bodyUpTo(request, TRIGGER_HOOK_BODY_MAX);
  if (!sent) return no(413, "The call's body is over 64 KB.");
  const raw = new TextDecoder().decode(sent);
  const token = /^Bearer\s+(\S+)$/i.exec(String(request.headers.get("authorization") || ""));
  if (!rec.hash || !token || !sameHex(await sha256(token[1]), rec.hash)) return no(401, "The token is missing or wrong: send it as Authorization: Bearer <token> (the owner makes it on gofarther.dev, Schedules).");
  const t = await triggersFor(bucket, rec.uid, rec.email, deps);
  const it = t.items.find((x) => x.id === rec.trigger);
  const h = it && it.hooks.find((x) => x.id === hook);
  if (!it || !h) { await drop(bucket, TRIGGER_HOOKS + hook + ".json"); return no(404, "There is no scheduled task at this address."); }
  if (!it.enabled) return no(409, "“" + it.name + "” is turned off.");
  const last = (it.runs || []).filter((r) => r.via === "webhook").at(-1);
  if (last && now - last.at < TRIGGER_HOOK_GAP_MS) return no(429, "At most one call a minute starts a run of this task.");
  const blocked = runNowBlocked(t, it, "webhook", cronLimits(env), now);
  if (blocked) return no(429, blocked);
  let text = "";
  if (raw.trim()) { try { const b = JSON.parse(raw); text = b && typeof b.text === "string" ? b.text : raw; } catch { text = raw; } }
  h.calls = (h.calls || 0) + 1;
  const chat = await startTrigger(env, bucket, deps, rec, t, it, cronLimits(env), now, true, { via: "webhook", text: givenText(text) });
  return chat ? reply({ type: "routine_fire", claude_code_session_id: chat, claude_code_session_url: publicBase(env) + "/?chat=" + chat }) : no(502, "The run could not start; see the task's runs on gofarther.dev.");
}

/**
 * THE PAGE'S SCHEDULES VIEW (signed in): GET schedules?chat=<id> lists the chat's crons and wake-up and the owner's cloud
 * scheduled tasks; POST cancels a cron (cancel), stops the wake-up (stopWake), turns a task off or on (trigger, enabled),
 * deletes a task (trigger, remove) or a web address (hook, remove), or makes a web address's token (hook, token: shown once).
 */
/** An environment a task may pick: one of the owner's, not archived (the Default always). Else the error to show. */
async function envPickError(bucket, uid, id) {
  if (!id) return "";
  const e = (await listEnvs(bucket, uid)).find((x) => x.id === id);
  return e && !e.archived ? "" : "body.environment_id: no environment “" + id + "” (pick one of yours, or Default)";
}

export async function schedulesRoute(request, env, uid, email, url, now = Date.now(), deps = null) {
  const bucket = env.CODER_BUCKET;
  const chat = String(url.searchParams.get("chat") || "");
  const cloud = !!(deps && deps.cloud);
  if (cloud) await openTriggers(bucket, uid, email);
  const view = async () => {
    const c = CHAT.test(chat) ? await readCrons(bucket, uid, chat) : { items: [], wake: null };
    const t = await settleRuns(bucket, uid, await readTriggers(bucket, uid)), asks = new Set((await readNews(bucket, uid)).asks), alerts = await alertsView(env, uid, cloud);
    // (The ones the page shows first: a run whose chat was archived or deleted since is Cancelled here as in the whole list.)
    const gone = new Set((await Promise.all(t.items.flatMap((x) => x.runs.filter((r) => r.via !== "rearm").slice(-3).filter((r) => r.result === "started" && !r.open && r.chat)).map(async (r) => ((await runStatus(bucket, uid, r)).status === "CANCELLED" ? r.chat : "")))).filter(Boolean));
    // (`needs`: that run stands still at a card, as a task on a computer says it. 2026-12-25.)
    return { ok: true, ...(cloud ? { cloud: true } : {}), ...alerts, trigger_max: cronLimits(env).triggerMax, environments: envListOut(await listEnvs(bucket, uid).catch(() => [])), crons: c.items.map((x) => ({ ...cronJob(x, now), tz: x.tz, next: iso(Math.max(now, x.fire ?? x.next), x.tz) })), wake: c.wake ? { at: c.wake.at, reason: c.wake.reason } : null, triggers: t.items.map((x) => ({ ...triggerView(x, publicBase(env)), view: x.hooks.length && !x.cron && !Number.isFinite(x.once) ? "alert" : "task", history_warning: historyWarning(x), run_counts: runCounts(x), runs: x.runs.filter((r) => r.via !== "rearm").slice(-5).reverse().map((r) => ({ at: r.at, result: gone.has(r.chat) ? "cancelled" : r.result, via: r.via || "", chat: r.chat || "", ...(r.why ? { why: r.why } : {}), ...(r.chat && asks.has(r.chat) ? { needs: true } : r.open ? { now: true } : {}) })), hooks: x.hooks.map((h) => (h.source === "github" ? { id: h.id, source: "github", repo: h.repo, events: h.events, calls: h.calls || 0 } : { id: h.id, url: publicBase(env) + "/api/coder/trigger-hook/" + h.id, hasToken: !!h.tokenAt, calls: h.calls || 0 })) })) };
  };
  // THE LIST'S FILTERS (list_triggers' enabled, recurring, include_completed): ?enabled=, ?recurring=, ?include_completed=.
  const flag = (n) => { const v = url.searchParams.get(n); return v === "true" ? true : v === "false" ? false : undefined; };
  // ONE TASK'S RUN HISTORY (routines.md: "a list of past runs"; History's Status filter): ?trigger=<id>&runs=1[&status=][&cursor=].
  if (request.method === "GET" && url.searchParams.get("runs")) {
    const it = (await settleRuns(bucket, uid, await readTriggers(bucket, uid), 50, String(url.searchParams.get("trigger") || ""))).items.find((x) => x.id === url.searchParams.get("trigger"));
    if (!it) return reply({ error: "no such scheduled task" }, 404);
    const status = String(url.searchParams.get("status") || "");
    const rows = [];
    const asks = new Set((await readNews(bucket, uid)).asks);
    for (const r of it.runs.filter((x) => x.via !== "rearm").slice().reverse()) rows.push({ ...(await runStatus(bucket, uid, r)), ...(r.chat && asks.has(r.chat) ? { needs: true, now: undefined } : {}) });
    const all = rows.filter((r) => !status || r.status === status.toUpperCase());
    const from = Math.max(0, parseInt(url.searchParams.get("cursor") || "0", 10) || 0), page = all.slice(from, from + RUNS_PAGE), more = from + RUNS_PAGE < all.length;
    return reply({ ok: true, trigger_id: it.id, data: page, has_more: more, ...(more ? { next_cursor: String(from + RUNS_PAGE) } : {}) });
  }
  if (request.method === "GET") {
    const v = await view();
    v.triggers = listFilter(v.triggers.map((x) => ({ ...x, ended: x.ended_reason || "", cron: x.cron_expression })), { enabled: flag("enabled"), recurring: flag("recurring"), include_completed: flag("include_completed") !== false }).map(({ ended, cron, ...x }) => x);
    // (The Schedule page's Failed filter, 2026-12-01: ?failed=true keeps the tasks whose last run failed.)
    if (flag("failed") === true) v.triggers = v.triggers.filter((x) => x.last_run && x.last_run.status === "FAILED");
    return reply(v);
  }
  if (request.method !== "POST") return reply({ error: "method" }, 405);
  let b = {}; try { b = (await request.json()) || {}; } catch { b = {}; }
  const L = cronLimits(env);
  // CREATE FROM THE PAGE (routines.md, "Create from the web"): { create: { name, prompt, cron_expression | run_once_at, repo,
  // timezone?, persistent_session_id?, effort?, connectors?, enabled? } }, checked as remote_trigger's create is.
  // GITHUB-EVENT TASKS ARE GONE (owner, 2026-12-04: "remove the github event stuff"): a new GitHub event source, from the
  // page's add route or inside a create or update, is refused; old ones still list (as no longer running) and can be removed.
  const ghAsk = (o) => !!(o && typeof o === "object" && (o.addGithub !== undefined || o.source === "github" || o.events !== undefined));
  // (BACK FOR THE CLOUD, 2026-12-24: by addGithub, for an account the cloud is open to.)
  if (ghAsk(b.create) || ghAsk(b.update) || (ghAsk(b) && !cloud)) return reply({ error: GH_EVENT_GONE }, 400);
  // STOPPED (owner, 2026-12-05): nothing that would run a cloud task or arm one; checked before anything is read or written.
  if (deps && deps.cloudPaused === true && (b.run === true || b.create || b.duplicate === true || b.enabled === true || b.update || b.addHook === true || b.token === true || b.createAlert || b.alert !== undefined)) return reply({ error: CLOUD_TASKS_STOPPED, paused: true }, 503);
  // CODER'S ALERTS (2026-12-27, coder-alerts.mjs): { createAlert } or { alert: id, update | enabled | remove }.
  if (b.createAlert !== undefined || b.alert !== undefined) {
    if (!cloud) return reply({ error: "Alerts run in the cloud, which isn’t open to this account." }, 403);
    const r = await alertAsk(env, { uid, email }, b, { fetchFn: deps.fetchFn, ctx: deps.ctx, coder: deps.coder, now, most: L.triggerMax, tasks: (await readTriggers(bucket, uid)).items.length });
    return r.error ? reply({ error: r.error, ...(r.question ? { question: true } : {}) }, r.status) : reply({ ...(await view()), ...r });
  }
  const fullOf = async (t) => t.items.length + (await alertCount(env, uid)) >= L.triggerMax, tooMany = "You have " + L.triggerMax + " tasks and alerts together, the most there can be. Remove one first.";
  if (b.create && typeof b.create === "object") {
    const t = await readTriggers(bucket, uid);
    if (await fullOf(t)) return reply({ error: tooMany }, 409);
    let it;
    try { const c = checkTrigger({ initiation: "human_request", ...b.create }, now, L, null, String(b.create.timezone || "UTC"), chat); delete c.noRepo; const ee = await envPickError(bucket, uid, b.create.environment_id !== undefined ? c.env : ""); if (ee) throw new Error(ee); it = cleanTrigger({ ...c, id: newTriggerId(), at: now, runs: [], hooks: [] }); } catch (e) { return reply({ error: String((e && e.message) || e).slice(0, 300) }, 400); }
    if (!it) return reply({ error: "the task could not be kept" }, 400);
    it.next = triggerNext(it, now); t.items.push(it);
    await writeTriggers(bucket, uid, email, t);
    return reply({ ...(await view()), created: it.id });
  }
  if (typeof b.cancel === "string" || b.stopWake === true) {
    if (!CHAT.test(chat)) return reply({ error: "no such chat" }, 404);
    const d = await readCrons(bucket, uid, chat);
    if (typeof b.cancel === "string") d.items = d.items.filter((x) => x.id !== b.cancel);
    if (b.stopWake === true) d.wake = null;
    await writeCrons(bucket, uid, email, chat, d);
    return reply(await view());
  }
  // RUN NOW (routines.md: "Click Run now to start a run immediately"; with optional text, wrapped as data): { trigger, run: true, text? }.
  // It is a paid run the owner pressed for; at most 30 an hour for a task and 100 across them (runNowBlocked).
  if (b.run === true && typeof b.trigger === "string") {
    const t0 = await readTriggers(bucket, uid);
    if (!t0.items.some((x) => x.id === b.trigger)) return reply({ error: "no such scheduled task" }, 404);
    if (!deps) return reply({ error: "runs can't start from here" }, 503);
    const blocked = runNowBlocked(t0, t0.items.find((x) => x.id === b.trigger), "run", L, now);
    if (blocked) return reply({ error: blocked }, 429);
    await runTriggersNow(env, bucket, deps, uid, email, [{ id: b.trigger, text: givenText(b.text) }], now);
    return reply(await view());
  }
  // ADD A GITHUB EVENT OR A WEB ADDRESS FROM THE PAGE (routines.md, "To add a trigger, click + in the Trigger row"):
  // { trigger, addGithub: { repo, events, filters? } } or { trigger, addHook: true }. Checked by the chat tool's own
  // create_webhook_trigger, then kept as a turn's ops are (applyCronTurn).
  if (typeof b.trigger === "string" && (b.addHook === true || (b.addGithub && typeof b.addGithub === "object"))) {
    if (cloud && b.addGithub && !(await seesRepo(env, bucket, uid, b.addGithub.repo, deps.fetchFn))) return reply({ error: "GitHub shows you no repository " + String(b.addGithub.repo || "").slice(0, 140) + ". Is Coder's GitHub App installed on it?" }, 400);
    const t0 = await readTriggers(bucket, uid);
    const st = cronState({ triggers: t0.items, limits: L, base: publicBase(env) });
    const body = b.addHook === true ? { source: "api" } : { source: "github", repo: b.addGithub.repo, events: b.addGithub.events, ...(b.addGithub.filters !== undefined ? { filters: b.addGithub.filters } : {}) };
    const r = JSON.parse(cronTool(st, "remote_trigger", { action: "create_webhook_trigger", trigger_id: b.trigger, body }, now));
    const out = JSON.parse(r.json);
    if (r.status !== 200) return reply({ error: (out.error && out.error.message) || "could not add it" }, r.status);
    await applyCronTurn(env, bucket, uid, email, "", cronResult(st), "", now, cloud ? { repoOk: async () => true } : {});
    return reply({ ...(await view()), added: out });
  }
  const t = await readTriggers(bucket, uid);
  const it = t.items.find((x) => x.id === b.trigger);
  if (!it) return reply({ error: "no such scheduled task" }, 404);
  // DUPLICATE (the Schedule page, 2026-12-01): { trigger, duplicate: true } makes a copy named "<name> (copy)", with no runs
  // and no event sources of its own, counted against the most tasks allowed.
  if (b.duplicate === true) {
    if (await fullOf(t)) return reply({ error: tooMany }, 409);
    const n = cleanTrigger({ ...it, name: String(it.name).slice(0, 73) + " (copy)", id: newTriggerId(), at: now, runs: [], hooks: [], ghOff: undefined, ended: undefined });
    if (!n) return reply({ error: "the task could not be copied" }, 400);
    n.next = triggerNext(n, now); t.items.push(n);
    await writeTriggers(bucket, uid, email, t);
    return reply({ ...(await view()), created: n.id });
  }
  let token = "";
  if (typeof b.hook === "string") {
    const h = it.hooks.find((x) => x.id === b.hook);
    if (!h) return reply({ error: "no such web address" }, 404);
    if (b.remove === true) { it.hooks = it.hooks.filter((x) => x !== h); await drop(bucket, TRIGGER_HOOKS + h.id + ".json"); }
    else if (b.token === true) {
      const a = new Uint8Array(32); crypto.getRandomValues(a);
      token = "gfh_" + [...a].map((x) => x.toString(16).padStart(2, "0")).join("");
      await putJson(bucket, TRIGGER_HOOKS + h.id + ".json", { uid, email: String(email || ""), trigger: it.id, hash: await sha256(token) });
      h.tokenAt = now;
    }
  } else if (b.update && typeof b.update === "object") {
    // EDIT FROM THE PAGE (routines.md: "Edit to change the name, prompt, repositories, environment, connectors, or any of the
    // task's triggers"): a partial update, as remote_trigger's update.
    try {
      const c = checkTrigger(b.update, now, L, it, it.tz, chat);
      delete c.noRepo;
      if (b.update.environment_id !== undefined) { const ee = await envPickError(bucket, uid, c.env); if (ee) throw new Error(ee); }
      const again = rearmBlocked(t, it, c, L, now);
      if (again) return reply({ error: again }, 429);
      const n = cleanTrigger({ ...it, noSchedule: undefined, once: undefined, chat: undefined, initiation: undefined, ended: undefined, connectors: undefined, env: undefined, model: undefined, ...c, id: it.id, at: it.at, runs: it.runs, hooks: it.hooks });
      if (!n) throw new Error("the task could not be kept");
      nextOf(it, n, now); t.items[t.items.indexOf(it)] = n;
    } catch (e) { return reply({ error: String((e && e.message) || e).slice(0, 300) }, 400); }
  } else if (b.remove === true) {
    await dropTriggerHooks(bucket, it);
    t.items = t.items.filter((x) => x !== it);
  } else if (typeof b.enabled === "boolean") {
    // (routines.md: "you turn it back on after reconnecting GitHub": it starts its 72 hours afresh.)
    if (b.enabled && it.ended === "github_disconnected") { it.ended = undefined; delete it.ghOff; }
    if (b.enabled && it.ended) return reply({ error: "“" + it.name + "” already ran its one run; give it a new time first." }, 409);
    // (A one-time task paused until its time had passed ran at once; as on a computer, it asks for a new time.)
    if (b.enabled && !it.enabled && Number.isFinite(it.once) && it.once <= now) return reply({ error: "“" + it.name + "”: its time has passed; give it a new time first." }, 409);
    const was = { ...it }; it.enabled = b.enabled; nextOf(was, it, now);
  }
  await writeTriggers(bucket, uid, email, t);
  return reply({ ...(await view()), ...(token ? { token } : {}) });
}

/**
 * THE SCHEDULE PAGE (owner, 2026-11-30: "Schedule" under "Pages" in the sidebar): every scheduled task of the owner's, across
 * all chats: each chat's crons and loop wake-up, and the cloud scheduled tasks. `chats` is the owner's chats ({ id, title,
 * repo }). Its Stop and Delete use schedulesRoute's own POSTs, with that row's chat.
 */
export async function allSchedules(bucket, uid, chats, now = Date.now()) {
  const named = new Map((chats || []).map((c) => [c.id, c]));
  const name = (id) => { const c = named.get(id); return c ? c.title || "New chat · " + String(c.repo || "").split("/").pop() : ""; };
  const items = [];
  for (const c of chats || []) {
    if (!c || !CHAT.test(String(c.id))) continue;
    const d = await readCrons(bucket, uid, c.id);
    for (const x of d.items) { const j = cronJob(x, now); items.push({ kind: "cron", id: j.id, chat: c.id, chatTitle: name(c.id), prompt: j.prompt, when: j.humanSchedule + (j.recurring ? "" : " (once)"), next: j.nextFireAt, enabled: true }); }
    if (d.wake) items.push({ kind: "wake", id: "wake", chat: c.id, chatTitle: name(c.id), prompt: d.wake.reason || "Loop wake-up", when: "Loop wake-up (once)", next: d.wake.at, enabled: true });
  }
  const t = await readTriggers(bucket, uid);
  for (const x of t.items) {
    const v = triggerView(x), last = x.runs.slice().reverse().find((r) => r.chat && named.has(r.chat));
    items.push({ kind: "trigger", id: x.id, name: v.name, chat: last ? last.chat : x.chat || "", chatTitle: last ? name(last.chat) : x.chat ? name(x.chat) : "", repo: v.repo, prompt: v.prompt, when: v.schedule, next: x.enabled && Number.isFinite(x.next) ? x.next : null, enabled: !!x.enabled, ...(x.ended ? { ended: x.ended } : {}) });
  }
  return { ok: true, items };
}

export { CRON_ID };

/** A GitHub event, said for the run it starts (data, not instructions): repository, event, action, number, title, who, link. */
export function ghEventText(event, p) {
  const x = p && typeof p === "object" ? p : {};
  const item = x.pull_request || x.issue || x.release || x.workflow_run || x.check_run || x.discussion || null;
  const lines = ["repository: " + String((x.repository && x.repository.full_name) || ""), "event: " + event + (x.action ? "." + x.action : "")];
  if (item && item.number) lines.push("number: " + item.number);
  if (item && (item.title || item.name)) lines.push("title: " + String(item.title || item.name).slice(0, 300));
  if (event === "push") lines.push("ref: " + String(x.ref || ""), "commits: " + (Array.isArray(x.commits) ? x.commits.length : 0), "head: " + String((x.head_commit && x.head_commit.message) || "").split("\n")[0].slice(0, 200));
  if (x.sender && x.sender.login) lines.push("by: " + x.sender.login);
  const link = (item && item.html_url) || (x.compare) || "";
  if (link) lines.push("link: " + String(link).slice(0, 300));
  if (x.comment && x.comment.body) lines.push("comment: " + String(x.comment.body).slice(0, 2000));
  return lines.join("\n").slice(0, 4000);
}

/**
 * A GITHUB EVENT FOR CLOUD SCHEDULED TASKS (create_webhook_trigger with source "github"; called from Coder's GitHub App webhook,
 * src/coder-mentions.mjs, once its signature is checked): each task listed for the repository whose events match starts one
 * run, as a scheduled one does (a new chat, the task's effort, the same 100 scheduled runs an hour; at most one a minute a task). Returns the
 * chats started.
 */
export async function githubTriggerEvent(env, deps, event, p, now = Date.now()) {
  const bucket = env.CODER_BUCKET;
  const repo = p && p.repository && typeof p.repository.full_name === "string" ? p.repository.full_name : "";
  if (!bucket || !repo || !event || event === "ping") return [];
  const k = ghIndexKey(repo);
  const list = await getJson(bucket, k, []);
  if (!Array.isArray(list) || !list.length) return [];
  const action = typeof p.action === "string" ? p.action : "";
  const keep = [], started = [];
  // (Coder's own comments and reviews, by its App or marked as its own, start no task: a run that comments would start the next.)
  if (deps.cloud && isOwnText((p.comment && p.comment.body) || (p.review && p.review.body) || "")) return [];
  for (const rec of list.slice(0, 200)) {
    if (!rec || typeof rec.uid !== "string" || !/^[\w-]{1,100}$/.test(rec.uid)) continue;
    // (On the owner's host: only accounts the cloud is open to, and only a repository their own login was seen to see. Kept in the list either way.)
    if (deps.cloud && !(deps.allowed(rec.email) && rec.checked === true)) { keep.push(rec); continue; }
    // (A blocked account's runs nothing, and stays in the list for when it is opened again.)
    if (await bucketBlocked(bucket, rec.uid)) { keep.push(rec); continue; }
    const t = await triggersFor(bucket, rec.uid, rec.email, deps);
    const it = t.items.find((x) => x.id === rec.trigger);
    const h = it && it.hooks.find((x) => x.id === rec.hook && x.source === "github");
    if (!it || !h || String(h.repo).toLowerCase() !== repo.toLowerCase()) continue;
    keep.push(rec);
    // (Pull request filters, routines.md#filter-pull-requests: all must match, or no run.)
    if (!it.enabled || !ghEventMatches(h.events, event, action) || !ghFiltersMatch(h.filters, p)) continue;
    const last = (it.runs || []).filter((r) => r.via === "github").at(-1);
    if (last && now - last.at < TRIGGER_HOOK_GAP_MS) continue;
    if (await githubOffNow(bucket, rec.uid)) continue;
    if (runsLastHour(t.items, now, ["github"]) >= cronLimits(env).runsPerHour) continue;
    // (The same delivery sent again starts nothing more.)
    if (deps.cloud && deps.delivery && !(await updateJson(bucket, "coder/github-once/" + encodeURIComponent("task " + rec.hook + " " + deps.delivery) + ".json", (x) => (x ? undefined : { at: now }))).wrote) continue;
    const login = deps.cloud ? String((await getJson(bucket, "coder/" + rec.uid + "/github.json", {})).login || "") : "";
    h.calls = (h.calls || 0) + 1;
    const chat = await startTrigger(env, bucket, deps, rec, t, it, cronLimits(env), now, true, { via: "github", repo, event: event + (action ? "." + action : ""), text: ghEventText(event, p), ...(deps.cloud && !eventTrusted(event, p, login) ? { untrusted: true } : {}) }).catch(() => null);
    if (chat) started.push(chat);
  }
  if (keep.length !== list.length) await putJson(bucket, k, keep);
  return started;
}
