// DELETE ALL GO FARTHER DATA ON THIS COMPUTER (owner, 2026-12-19; the reference app's `purge` command with `--all`, whose docs
// say it deletes "transcripts and auto memory", "per-session tasks/, debug/, and file-history/ entries", the prompt history and
// the project's entry in its config, "(trust, history, MCP servers)", and nothing else: it keeps the login, the user's own
// settings file, instructions, skills, plugins, subagent memory, and never touches the project's own files or folder).
//
// What this deletes, all on this computer only (nothing on Coder's server, and not the account):
//   - in the app's data folder (userData): the trusted folders and repositories, the worktrees chats took, the saved local
//     environments, the scheduled tasks, the chats' timed prompts, Keep computer awake, the voice's
//     settings, talk, past talks, picks and saved words (voice-terms.json), the files chats sent, the window's place, the
//     activity log, the app's logs, and what older versions of the app left (OLD, below);
//   - in Coder's own home folder (~/.coder): projects/ (each project's memory, undo snapshots, plans, task lists and
//     background output: the reference app's projects/, tasks/ and file-history/), debug/ (the chats' debug logs),
//     scheduled-tasks/ (the scheduled tasks' prompts) and activity.jsonl (the Activity page's list).
// What it keeps: the sign-in (userData/account.bin, the install id and the browser storage), the agent's code, Remote Control's
// settings and the phone helper (an installed part with its own switch), your own instructions and settings in ~/.coder
// (CODER.md, settings.json, rules, skills, commands, agents, workflows, output styles, plugins, connector sign-ins, helpers'
// memory), and every project file: a project's own .coder/ and CODER.md, the folders chats with no folder made
// (~/.coder/chats), the GitHub copies (~/.coder/repos) and the chats' worktrees (~/.coder/worktrees).
//
// HOW (as the reference app: it shows the plan, asks, deletes, and lists what it could not delete): the page asks, the person
// types DELETE, and main.js leaves a note (wipe-pending.json) and restarts the app; the next start deletes everything listed
// BEFORE anything else runs, so no chat, task or window can write its file back, then says what it deleted and what it
// couldn't. Nothing is followed through a link: a link in the way is left, and listed for the person to delete by hand.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const PENDING = "wipe-pending.json";
const WORD = "DELETE";

// (Each with what it is, in plain words, for the list after.)
const USER_DATA = [
  ["local-folders.json", "trusted folders"],
  ["local-repos.json", "trusted repositories"],
  ["gloopy-folders.json", "folders Mate may always use"],
  ["local-worktrees.json", "chats' worktree list"],
  ["local-envs.json", "saved local environments"],
  ["scheduled-tasks.json", "scheduled tasks"],
  ["session-crons.json", "chats' timed prompts"],
  ["waiting-messages.json", "messages that waited"],
  ["kept-modes.json", "the modes chosen last"],
  ["keep-awake.json", "Keep computer awake"],
  ["voice.json", "voice settings"],
  ["voice-transcript-coder.json", "voice talk"], ["voice-past-coder.json", "voice's past talks"],
  ["voice-picks.json", "voice's picks"],
  ["voice-terms.json", "voice's saved words"],
  ["voice-memory.json", "folders' memory switches, for the voice"],
  ["sent-files.json", "files chats sent"],
  ["chat-retention.json", "which chats' files to keep"],
  ["accounts", "the same for other accounts used on this computer"],
  ["window.json", "the window's place"],
  ["activity.json", "activity log"],
  ["activity.jsonl", "activity log"],
  ["activity", "activity log"],
  ["logs", "logs"],
  // (OLD: what versions before 2026-12-29 kept, for controlling the computer's screen and an older layout.)
  ["computer.json", "old computer control settings"],
  ["screen-helper.json", "old screen control settings"],
  ["voice-transcript.json", "old voice talk"], ["voice-past.json", "old voice talks"],
  ["voice-transcript-screen.json", "old voice talk"], ["voice-past-screen.json", "old voice talks"],
  ["coder-window.json", "the window's old place"], ["one-view.json", "an old layout setting"],
];
const CODER_HOME = [
  ["projects", "this computer's chats, their memory, undo snapshots, plans and background output"],
  ["debug", "chats' debug logs"],
  ["scheduled-tasks", "scheduled tasks' prompts"],
  ["activity.jsonl", "activity log"],
];
// (Kept on purpose, said in the plan so a reader knows it wasn't forgotten.)
const KEPT = [
  "the sign-in (account.bin, desktop-install.json with its copy, and the browser storage)",
  "the list of sites Mate's browser is signed in to, as those sign-ins stay (gloopy-signins.json), and whether the app keeps running or starts when you log in (background.json)",
  "the agent's code (agent/)",
  "light or dark, the last version you saw What's new for, and which account's data is here (look.json, whats-new.json, account-data.json)",
  "Remote Control's settings and the phone helper",
  "~/.coder's CODER.md, settings.json, rules, skills, commands, agents, workflows, output styles, plugins, connector sign-ins and helpers' memory",
  "project files: a project's own .coder/ and CODER.md, ~/.coder/chats, ~/.coder/repos, ~/.coder/worktrees",
];

const isLink = (p, fsx) => { try { return fsx.lstatSync(p).isSymbolicLink(); } catch { return false; } };
const exists = (p, fsx) => { try { fsx.lstatSync(p); return true; } catch { return false; } };

/**
 * What would be deleted. `userData`: the app's data folder; `home`: the person's home folder; `logs`: the app's logs folder when
 * it is not in userData (a Mac's ~/Library/Logs/Go Farther), only if its own name is the app's (`appName`).
 * -> { items: [{ path, what }], blocked: [{ path, what, why }], kept: [...] }: only what is there.
 */
function wipePlan({ userData, home, logs = "", appName = "Go Farther", fsx = fs }) {
  const items = [], blocked = [];
  const add = (base, name, what) => {
    const p = path.join(base, name);
    if (!exists(p, fsx)) return;
    if (isLink(p, fsx)) blocked.push({ path: p, what, why: "it is a link; delete what it points to by hand" });
    else items.push({ path: p, what });
  };
  if (userData && path.isAbsolute(userData)) for (const [n, w] of USER_DATA) {
    add(userData, n, w);
    // (Put aside because it was damaged, or half written when the computer stopped: the same things are in it. keep-file.js. 2026-12-26.)
    if (n.endsWith(".json")) for (const x of [".damaged", ".part"]) add(userData, n + x, w);
  }
  if (logs && path.isAbsolute(logs) && path.basename(logs) === appName && path.dirname(logs) !== path.resolve(String(userData || ""))) {
    if (exists(logs, fsx)) { if (isLink(logs, fsx)) blocked.push({ path: logs, what: "logs", why: "it is a link; delete what it points to by hand" }); else items.push({ path: logs, what: "logs" }); }
  }
  if (home && path.isAbsolute(home)) {
    const top = path.join(home, ".coder");
    if (exists(top, fsx) && isLink(top, fsx)) {
      for (const [n, w] of CODER_HOME) blocked.push({ path: path.join(top, n), what: w, why: "~/.coder is a link; delete it by hand" });
    } else for (const [n, w] of CODER_HOME) add(top, n, w);
  }
  return { items, blocked, kept: KEPT.slice() };
}

/** Deletes what the plan lists. -> { deleted: [{ path, what }], failed: [{ path, what, why }] } (the plan's blocked ones too). */
function runWipe(plan, { fsx = fs } = {}) {
  const deleted = [], failed = plan.blocked.map((b) => ({ ...b }));
  for (const it of plan.items) {
    try {
      // (A last check: never through a link, even one made since the plan.)
      if (isLink(it.path, fsx)) { failed.push({ ...it, why: "it is a link; delete what it points to by hand" }); continue; }
      fsx.rmSync(it.path, { recursive: true, force: true, maxRetries: 3 });
      if (exists(it.path, fsx)) failed.push({ ...it, why: "it is still there" });
      else deleted.push(it);
    } catch (e) { failed.push({ ...it, why: String((e && e.code) || (e && e.message) || e) }); }
  }
  return { deleted, failed };
}

/** The page's request, checked here too: only the word typed exactly. */
const confirmed = (o) => !!o && typeof o === "object" && o.confirm === WORD;

/** Leaves the note the next start acts on. */
function markPending(userData, { fsx = fs, now = Date.now() } = {}) {
  fsx.mkdirSync(userData, { recursive: true });
  fsx.writeFileSync(path.join(userData, PENDING), JSON.stringify({ at: now }));
  return true;
}

/**
 * AT START, before anything else (main.js): when the note is there, delete, then take the note away. -> the result, or null when
 * nothing was asked. The note goes even when something failed, so a start never deletes twice without being asked again.
 */
function runPending({ userData, home, logs = "", appName = "Go Farther", fsx = fs }) {
  const note = path.join(userData, PENDING);
  if (!exists(note, fsx)) return null;
  let res;
  try { res = runWipe(wipePlan({ userData, home, logs, appName, fsx }), { fsx }); }
  finally { try { fsx.rmSync(note, { force: true }); } catch { /* the next start tries again */ } }
  return res;
}

/** The words shown after the restart. */
function resultWords(res) {
  if (!res) return null;
  const head = res.failed.length ? "Some Go Farther data on this computer couldn't be deleted." : "Go Farther's data on this computer was deleted.";
  const done = res.deleted.length ? "Deleted: " + [...new Set(res.deleted.map((d) => d.what))].join(", ") + "." : "There was nothing to delete.";
  const left = res.failed.length ? "\n\nNot deleted (delete these by hand):\n" + res.failed.map((f) => "• " + f.path + " (" + f.why + ")").join("\n") : "";
  return { message: head, detail: done + "\nYour project files and your account were not touched." + left, failed: res.failed.length > 0 };
}

module.exports = { WORD, PENDING, USER_DATA, CODER_HOME, KEPT, wipePlan, runWipe, confirmed, markPending, runPending, resultWords };
