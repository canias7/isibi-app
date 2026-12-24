// WHAT AN ENVIRONMENT'S SETUP SCRIPT MADE, KEPT FOR ITS NEXT CHATS (2026-12-24; as Claude Code's: "the setup script runs … the
// first time you start a session in an environment. After it completes … later sessions start with your … tools … already on
// disk"). An account's chats share one machine (coder-hub.mjs), each behind walls of its own, so two sides work here:
//
//   the chat's service   after its script ended well, before the AI's first step, copies what the script made (its layer over the
//                        clean system, and the new files of its home) to <data>/.setup-keep/<key>; and, starting a chat whose
//                        script is due, copies a kept one into its own fresh layer in place of running the script
//   the hub              moves a finished copy to <machine's disk>/setup-kept, and shows that folder READ-ONLY to each chat's
//                        service. It removes old ones.
//
// NOTHING A CHAT DOES CHANGES A KEPT ONE: a chat only ever gets a copy, in its own layer; the folder is root's, outside every
// chat's view of the disk, and read-only where a service reads it; the AI's commands (in the admin sandbox) can't see it.
// The copy is taken before the AI has done anything in the chat, so nothing the AI did is in it, nor any variable or key (the
// script is given none).
//
// Run again when the script, the network setting, the chat's repositories or the machine's system changed (they are in the
// key), and after two days. Not kept: a script that failed or was stopped at five minutes, one that wrote in the chat's own
// folders (its repository's packages: they are that chat's), and one that made a lot (MAX_KB).
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const KEPT_MS = 2 * 24 * 3600 * 1000;
export const MAX_KB = 6 * 1024 * 1024, KEPT_MOST = 6;
/** Free space that must be left after a copy. */
export const LEAVE = 3 * 1024 ** 3;
/** Where a chat's service sees the kept ones, read-only (coder-hub.mjs WALLS). */
export const SHOWN_AT = "/run/setup-kept";
export const KEEP_IN = ".setup-keep";
const KEY = /^[0-9a-f]{64}$/;

/** The kept one's name: everything the script's result may depend on. */
export const keptKey = ({ env, script, scriptIn = "", net = {}, repos = [], image = "", tools = "" }) => createHash("sha256").update(JSON.stringify([1, String(env), String(script), scriptIn === "repo" ? "repo" : "", net.mode, net.hosts || [], net.defaults !== false, net.denied || [], [...repos].sort(), String(image), String(tools)])).digest("hex");

const doneAt = (dir) => { try { const at = Number(JSON.parse(readFileSync(join(dir, "done.json"), "utf8")).at); return at > 0 ? at : 0; } catch { return 0; } };
const runs = (cmd, args) => new Promise((ok) => { const c = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] }); let said = ""; c.stderr.on("data", (b) => { if (said.length < 2000) said += b; }); c.once("error", (e) => ok({ code: -1, said: e.message })); c.once("close", (code) => ok({ code, said: said.trim().slice(-300) })); });
const freeOf = (at) => { const s = statfsSync(at); return s.bavail * s.bsize; };
const kb = (dirs) => { const r = spawnSync("du", ["-xskc", ...dirs], { encoding: "utf8", timeout: 60_000 }); return Number(/^(\d+)\s+total$/m.exec(String(r.stdout || ""))?.[1] || Infinity); };

/** A mark made just before the script runs: what changed after it is the script's. */
export function startMark(data) {
  const at = join(data, KEEP_IN); rmSync(at, { recursive: true, force: true }); mkdirSync(at, { recursive: true, mode: 0o700 }); chmodSync(at, 0o700);
  writeFileSync(join(at, ".since"), ""); return join(at, ".since");
}
/** Whether anything under these folders changed after the mark (git's own notes aside). */
export function wroteIn(dirs, since) {
  const there = dirs.filter((d) => d && existsSync(d)); if (!there.length) return false;
  const r = spawnSync("find", [...there, "-mindepth", "1", "-name", ".git", "-prune", "-o", "-cnewer", since, "-print", "-quit"], { encoding: "utf8", timeout: 60_000 });
  return r.status !== 0 || !!String(r.stdout || "").trim();
}
/**
 * AFTER A SCRIPT THAT ENDED WELL: what it made, as <data>/.setup-keep/<key>, for the hub to take. "" when it was kept, else why
 * not. `upper`: the chat's layer; `home`: dev's; `mine`: the chat's own folders, where a result can't be shared.
 */
export async function keepSetup({ data, key, upper, home = null, mine = [], since, free = freeOf, now = Date.now, max = MAX_KB }) {
  const top = join(data, KEEP_IN), to = join(top, key + ".new");
  try {
    if (!KEY.test(key) || !existsSync(since)) return "nothing to keep";
    if (wroteIn(mine, since)) return "it wrote in the chat's own folders";
    const size = kb([upper]);
    if (size > max) return "it made too much to keep";
    if (free(data) < size * 1024 * 2 + LEAVE) return "too little room on the disk";
    mkdirSync(to, { recursive: true, mode: 0o700 });
    const a = await runs("cp", ["-a", "--", upper, join(to, "upper")]); if (a.code !== 0) throw new Error(a.said);
    if (home && existsSync(home)) {
      // (Only what is new since the script began: the rest every home has. Coder's own notes there are the chat's.)
      const h = await runs("bash", ["-c", 'set -euo pipefail; cd -- "$1"; find . -mindepth 1 -path ./.coder -prune -o -cnewer "$2" ! -type s -print0 | tar --null --no-recursion --numeric-owner -T - -cf "$3"', "keep", home, since, join(to, "home.tar")]);
      if (h.code !== 0) throw new Error(h.said);
    }
    writeFileSync(join(to, "done.json"), JSON.stringify({ at: now() }), { mode: 0o600 });
    renameSync(to, join(top, key));
    return "";
  } catch (e) { rmSync(to, { recursive: true, force: true }); return String((e && e.message) || e).slice(0, 200) || "it could not be copied"; }
}
/** When a kept one may be used now: when it was made, in milliseconds; else 0. */
export const keptAt = (key, { from = SHOWN_AT, now = Date.now } = {}) => { if (!KEY.test(key)) return 0; const at = doneAt(join(from, key)); return at && now() - at < KEPT_MS && now() >= at - 60_000 ? at : 0; };
/**
 * A KEPT ONE INTO A CHAT'S FRESH LAYER, before its sandbox starts: true when it is all there. On any trouble the layer is
 * emptied again and the script runs as it would have.
 */
export async function useKept({ key, upper, home = null, from = SHOWN_AT, free = freeOf }) {
  const src = join(from, key);
  try {
    // (Only into a layer nothing has been done in yet: a chat that has one is never written over.)
    if (!existsSync(upper) || readdirSync(upper).length) return false;
    if (free(upper) < kb([src]) * 1024 + LEAVE) return false;
    const a = await runs("cp", ["-a", "--", join(src, "upper") + "/.", upper]); if (a.code !== 0) throw new Error(a.said);
    if (home && existsSync(join(src, "home.tar"))) { const h = await runs("tar", ["--numeric-owner", "-xpf", join(src, "home.tar"), "-C", home]); if (h.code !== 0) throw new Error(h.said); }
    return true;
  } catch { try { for (const f of readdirSync(upper)) rmSync(join(upper, f), { recursive: true, force: true }); } catch { /* the sandbox says so */ } return false; }
}

// ── The hub's side ──
/** Takes the finished copies of a chat (`from`: its own <data>) into `kept`. A good one already there stays. */
export function takeKept(from, kept, { now = Date.now } = {}) {
  const at = join(from, KEEP_IN); let n = 0;
  let names; try { names = readdirSync(at); } catch { return 0; }
  for (const k of names) {
    if (!KEY.test(k)) continue;
    const src = join(at, k), to = join(kept, k);
    try {
      if (!doneAt(src) || keptAt(k, { from: kept, now })) { rmSync(src, { recursive: true, force: true }); continue; }
      // (The old one goes aside first: a chat copying it meanwhile fails, and runs its script.)
      if (existsSync(to)) { const old = to + ".old"; rmSync(old, { recursive: true, force: true }); renameSync(to, old); rmSync(old, { recursive: true, force: true }); }
      renameSync(src, to); n++;
    } catch { rmSync(src, { recursive: true, force: true }); }
  }
  return n;
}
/** Old ones go; the newest KEPT_MOST stay, and none while the disk is short. */
export function pruneKept(kept, { now = Date.now, free = freeOf, most = KEPT_MOST } = {}) {
  let all; try { all = readdirSync(kept); } catch { return 0; }
  const good = all.filter((k) => keptAt(k, { from: kept, now })).sort((a, b) => doneAt(join(kept, b)) - doneAt(join(kept, a)));
  const stay = new Set(free(kept) < LEAVE ? [] : good.slice(0, most)); let n = 0;
  for (const k of all) if (!stay.has(k)) { try { if (KEY.test(k) || now() - statSync(join(kept, k)).mtimeMs > 3600_000) { rmSync(join(kept, k), { recursive: true, force: true }); n++; } } catch { /* next time */ } }
  return n;
}
