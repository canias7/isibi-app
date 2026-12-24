// A LOCAL CHAT'S SESSION TIMERS, KEPT ON DISK (the owner's call O1 of 2026-12-21, matching Claude Code). Claude Code's
// scheduled-tasks docs: "When you resume with `claude --resume` or `claude --continue`, Claude Code restores tasks scheduled
// with `CronCreate`, except expired recurring tasks and one-shot tasks whose time has passed"; "A restored recurring task
// doesn't fire for the runs it missed while the session wasn't running. Its next run is the first one due after you resume";
// "After you resume, rerun your earlier `/loop` command to restart a self-paced loop" (so a ScheduleWakeup wake-up is not
// kept); and CronCreate's `durable: true` "requests persistence ... so the job survives restarts".
//
// In Coder the open desktop app is every local chat's session, so reopening the app resumes them: the page
// (public/coder.js LOCAL CRONS) saves each chat's cron_create jobs here whenever they change, and loads them all when it
// starts, dropping what Claude Code drops and moving each recurring job's next run past the time the app was closed. One
// JSON file in the app's own data folder; nothing in it is a secret (a job's id, cron, prompt and times).
"use strict";
const fs = require("fs");
const path = require("path");

const MAX_CHATS = 500, MAX_JOBS = 50, PROMPT_MAX = 4000;
// (A private chat, local.js PRIVATE_CHAT, leaves nothing on the disk: its timers are never kept. 2026-12-22.)
const PRIVATE_CHAT = /^priv-/;
const CHAT_ID = /^[A-Za-z0-9_-]{1,120}$/, JOB_ID = /^[0-9a-f]{8}$/;

/** One job as kept: the fields the page needs to schedule it again, checked; null when it isn't one. */
function cleanJob(j) {
  if (!j || typeof j !== "object" || !JOB_ID.test(String(j.id || ""))) return null;
  const cron = String(j.cron || "").trim().split(/\s+/).join(" ");
  const prompt = typeof j.prompt === "string" ? j.prompt.slice(0, PROMPT_MAX) : "";
  if (cron.split(" ").length !== 5 || cron.length > 200 || !prompt.trim()) return null;
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : undefined);
  const recurring = j.recurring !== false;
  const out = { id: String(j.id), cron, prompt, recurring, durable: j.durable === true, at: n(j.at) || 0, next: n(j.next) };
  if (recurring && n(j.expires) !== undefined) out.expires = n(j.expires);
  if (typeof j.loop === "string" && j.loop) out.loop = j.loop.slice(0, 300);
  if (typeof j.tz === "string" && j.tz.length <= 64) out.tz = j.tz;
  // (`held`: switched off with its chat, one from before chats were kept on the computer; `told`: the person was told. 2026-12-24.)
  if (j.held === true) out.held = true;
  if (j.told === true) out.told = true;
  return out.next === undefined ? null : out;
}

function makeSessionCrons({ file }) {
  const read = () => {
    try {
      const x = JSON.parse(fs.readFileSync(file, "utf8"));
      return x && typeof x === "object" && x.chats && typeof x.chats === "object" && !Array.isArray(x.chats) ? x : { chats: {} };
    } catch { return { chats: {} }; }
  };
  const write = (x) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + ".tmp-" + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(x), { mode: 0o600 });
    fs.renameSync(tmp, file);
  };
  /** Every chat's kept jobs: { chat: [job, ...] }. */
  function load() {
    const out = {};
    for (const [chat, list] of Object.entries(read().chats)) {
      if (!CHAT_ID.test(chat) || !Array.isArray(list)) continue;
      const jobs = list.map(cleanJob).filter(Boolean).slice(0, MAX_JOBS);
      if (jobs.length) out[chat] = jobs;
    }
    return out;
  }
  /** A chat's jobs as they stand now (an empty list forgets the chat). */
  function save(chat, jobs) {
    const id = String(chat || "");
    if (!CHAT_ID.test(id)) return { error: "not a chat id" };
    if (PRIVATE_CHAT.test(id)) return { ok: true, kept: 0 };
    const x = read();
    const list = (Array.isArray(jobs) ? jobs : []).map(cleanJob).filter(Boolean).slice(0, MAX_JOBS);
    if (list.length) x.chats[id] = list; else delete x.chats[id];
    const ids = Object.keys(x.chats);
    if (ids.length > MAX_CHATS) for (const k of ids.slice(0, ids.length - MAX_CHATS)) delete x.chats[k];
    write(x);
    return { ok: true, kept: list.length };
  }
  return { load, save, file };
}

module.exports = { makeSessionCrons, cleanJob, MAX_JOBS };
