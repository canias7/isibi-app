// GLOOPY'S HOST: THE COMPUTERS (2026-12-24), one of each kind for each account: which are awake, whose turn it is, and when each sleeps.
// It knows nothing of Docker or Firecracker; a driver (driver-container.mjs, driver-microvm.mjs) does the work:
//
//   refuse(account) → "" or why this driver doesn't serve it      image() → what a computer started now would run
//   create(m)  start(m) → { url }  sleep(m)  close(m) (well, nothing remembered)  kill(m)  alive(m)  address(m) → url or null  list() → [{ name, running }]
//   renew(m, how)  remove(m)  copyOut(m, stream)  copyIn(m, stream)
//
// MEMORY IS NEVER PROMISED TWICE. A computer counts with its full size from the moment it starts until it is asleep, and so
// does a place kept for somebody. When the next one doesn't fit, it waits in line: first come, first served, one
// place each, kept over a restart. Somebody waiting makes idle computers go to sleep after a minute instead of ten, the one
// unused for longest first. A freed place is kept for the first in line for two minutes, and `onRoom` tells the Worker.
//
// NEVER ASLEEP DURING A JOB: each computer is asked (its /busy) before it is put to sleep, with the same rules Coder's
// cloud computers had (src/coder-watch.mjs holdDecision).
import { holdDecision, HOLD_MAX_MS, bgHoldFor, BG_MAX_CAP_MS } from "../src/coder-watch.mjs";
import { machineName, partsOf, newKey } from "./store.mjs";
import { memoryWeHave } from "./config.mjs";

const LINE_MAX_MS = 24 * 60 * 60 * 1000;
export const BUSY_MS = 5000;
/**
 * WHAT A COMPUTER SAYS OF ITSELF KEEPS IT AWAKE ONLY SO LONG (2026-12-24). Whoever has it may have changed what answers /busy, and
 * "still working" for ever would hold its memory from everybody else. Counted here, since the website last asked something of
 * it: the longest a job and then the longest background command may take. After that it sleeps like any other.
 */
export const HELD_MOST_MS = HOLD_MAX_MS + bgHoldFor(BG_MAX_CAP_MS);
/** So much more taken on this machine's disk since it woke, with the disk nearly full, and it is stopped (keepDisk). */
export const GREW_GB = 1;
const within = (p, ms, late) => { let t; return Promise.race([p, new Promise((ok) => { t = setTimeout(() => ok(late), ms); })]).finally(() => clearTimeout(t)); };

export function makePool({ config, driver, store, freeDiskGb, askBusy, now = Date.now, log = () => {}, onRoom = () => {}, onEnded = () => {} }) {
  const { data } = store;
  // whose (store.mjs partsOf) → { state: waking | awake | sleeping | held, memoryMb, url, lastUsed, inflight, done }
  const lives = new Map();
  // (Each kind has its own size: config.machines. `limit`: totalMemoryMb, or less when this machine doesn't have that much.)
  const sizeOf = (id) => config.machines[partsOf(id).kind];
  let limit = config.totalMemoryMb;
  const save = () => { try { store.save(); } catch (e) { log("records not saved: " + e.message); } };

  // ── ROOM ──
  const kept = () => data.line.filter((x) => x.until);
  const usedMb = () => [...lives.values()].reduce((s, l) => s + l.memoryMb, 0) + kept().reduce((s, x) => s + (lives.has(x.id) ? 0 : sizeOf(x.id).memoryMb), 0);
  const placeOf = (id) => { const i = data.line.filter((x) => !x.until).findIndex((x) => x.id === id); return i < 0 ? 0 : i + 1; };
  const leaveLine = (id) => { const n = data.line.length; data.line = data.line.filter((x) => x.id !== id); if (data.line.length !== n) save(); };
  /** Free places go to the first in line. Answers who got one. */
  function serveLine() {
    const got = [];
    const t = now();
    const was = data.line.length;
    data.line = data.line.filter((x) => (x.until ? x.until > t : t - x.asked < LINE_MAX_MS));
    for (const x of data.line) {
      if (x.until) continue;
      // (A big one first in line is never passed by small ones that would fit: it could wait for ever.)
      if (usedMb() + sizeOf(x.id).memoryMb > limit) break;
      x.until = t + config.reserveSeconds * 1000;
      got.push(x.id);
    }
    if (got.length || data.line.length !== was) save();
    if (got.length) { log("a computer is free for " + got.length + " waiting"); try { onRoom(got); } catch { /* told at the next tick */ } }
    return got;
  }
  /** May this computer start now? (No wait inside: checked and taken in one step.) */
  function admit(id) {
    const mine = data.line.find((x) => x.id === id);
    if (mine && mine.until > now()) return true;
    if (data.line.some((x) => !x.until && x.id !== id && (!mine || x.at < mine.at))) return false; // (somebody is before it)
    return usedMb() + sizeOf(id).memoryMb <= limit;
  }
  function joinLine(id) {
    const mine = data.line.find((x) => x.id === id);
    if (mine) mine.asked = now(); else data.line.push({ id, at: now(), asked: now() });
    save();
  }

  // ── ASLEEP ──
  /** Which code it runs (container/coder-hub.mjs codeNow), for status(); a change is told in the log. */
  function noteCode(rec, c) {
    if (!c || typeof c !== "object") return;
    const word = (x) => String(x || "").replace(/[^\w .,:;()'-]/g, " ").slice(0, 300);
    const now = { version: word(c.version), image: word(c.image), ...(c.note ? { note: word(c.note) } : {}) }, was = rec.code || {};
    const running = Object.fromEntries(Object.entries(c.running && typeof c.running === "object" ? c.running : {}).slice(0, 5).map(([k, n]) => [word(k), Number(n) || 0]));
    if (was.version !== now.version) log(rec.name + " runs the code " + now.version + (now.version === now.image ? " (its image's own)" : ""));
    if (now.note && was.note !== now.note) log(rec.name + ": " + now.note);
    const changed = was.version !== now.version || was.image !== now.image || was.note !== now.note;
    rec.code = { ...now, running };
    if (changed) save();
  }
  async function busyOf(id, live) {
    const rec = data.machines[id];
    const st = await within(Promise.resolve(askBusy({ url: live.url, key: rec.key })).catch(() => null), BUSY_MS, null);
    noteCode(rec, st && st.code);
    if (st && st.unsaved > 0) { try { onEnded(id); } catch { /* the tick */ } }
    return st;
  }
  /** Put to sleep now, unless it was used while its /busy was asked. `seen`: its lastUsed when that began. */
  function toSleep(id, seen = null) {
    const live = lives.get(id), rec = data.machines[id];
    if (!live || live.state !== "awake" || live.inflight > 0 || (seen !== null && live.lastUsed !== seen)) return null;
    live.state = "sleeping";
    live.done = (async () => {
      const t0 = now();
      try { await driver.sleep(rec); log(rec.name + " asleep in " + (now() - t0) + " ms"); }
      catch (e) { log(rec.name + " would not sleep (" + e.message + "): stopped"); await driver.kill(rec).catch((x) => log(rec.name + " would not stop: " + x.message)); }
      lives.delete(id);
      rec.awake = false; rec.sleptAt = now(); save();
      serveLine();
    })();
    return live.done;
  }
  /** Idle computers go to sleep for the ones waiting. */
  async function makeRoom() {
    // (Memory enough for everybody in line, less what is free and what is on its way.)
    let want = data.line.filter((x) => !x.until).reduce((n, x) => n + sizeOf(x.id).memoryMb, 0) - (limit - usedMb()) - [...lives.values()].filter((l) => l.state === "sleeping").reduce((n, l) => n + l.memoryMb, 0);
    const going = [...lives.values()].filter((l) => l.state === "sleeping").map((l) => l.done);
    const idle = [...lives].filter(([, l]) => l.state === "awake" && !l.inflight && now() - l.lastUsed >= config.yieldIdleSeconds * 1000).sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [id, live] of idle) {
      if (want <= 0) break;
      const seen = live.lastUsed;
      if (holdDecision(await busyOf(id, live)).hold) continue;
      const p = toSleep(id, seen);
      if (p) { going.push(p); want -= live.memoryMb; }
    }
    await Promise.all(going);
  }

  // ── AWAKE ──
  function record(id) {
    let rec = data.machines[id];
    if (!rec) {
      const taken = new Set(Object.values(data.machines).map((m) => m.slot));
      let slot = 1; while (taken.has(slot)) slot++;
      rec = data.machines[id] = { id: id, ...partsOf(id), name: machineName(id), slot, key: newKey(), at: now(), made: false, awake: false };
    }
    return Object.assign(rec, sizeOf(id));
  }
  function wake(id) {
    const rec = record(id);
    const live = { state: "waking", memoryMb: rec.memoryMb, url: "", lastUsed: now(), inflight: 0, since: now(), left: false, done: null };
    lives.set(id, live);
    leaveLine(id);
    save();
    live.done = (async () => {
      const t0 = now();
      try {
        if (!rec.made) { await driver.create(rec); rec.made = true; save(); }
        const r = await driver.start(rec);
        live.url = r.url; live.state = "awake"; live.lastUsed = live.asked = now(); live.diskAt = usedGb(rec);
        rec.awake = true; rec.image = driver.image(); save();
        log(rec.name + " awake in " + (now() - t0) + " ms" + (r.how ? " (" + r.how + ")" : ""));
        // (Whoever asked stopped waiting for it: the Worker is told it is up.)
        if (live.left) { try { onRoom([id]); } catch { /* the tick */ } }
        return { ok: true };
      } catch (e) {
        log(rec.name + " did not start: " + e.message);
        await driver.kill(rec).catch(() => {});
        lives.delete(id); rec.awake = false; save();
        serveLine();
        return { ok: false, why: "error", say: String(e.message).slice(0, 300) };
      }
    })();
    return live;
  }
  /**
   * THE COMPUTER, AWAKE: { ok: true, url, key, end() } (call `end` when the request is over), or { ok: false, why }:
   * "full" (with `place` in line) · "starting" · "disk" · "accounts" · "not-allowed" · "error" (`say`).
   */
  async function get(id, { waitMs = config.startSeconds * 1000 } = {}) {
    const refused = sizeOf(id) ? driver.refuse(partsOf(id).account) : "this host has no such kind of computer";
    if (refused) return { ok: false, why: "not-allowed", say: refused };
    if (sizeOf(id).memoryMb > limit) return { ok: false, why: "error", say: "this machine does not have enough free memory for one such computer" };
    const until = now() + waitMs;
    for (;;) {
      const live = lives.get(id);
      if (live && live.state === "awake") {
        live.inflight++; live.lastUsed = live.asked = now();
        const rec = data.machines[id];
        let over = false;
        return { ok: true, url: live.url, key: rec.key, end() { if (over) return; over = true; live.inflight--; live.lastUsed = now(); } };
      }
      const left = until - now();
      if (live) {
        const r = left > 0 ? await within(live.done, left, "late") : "late";
        if (r === "late") { live.left = true; return { ok: false, why: "starting" }; }
        if (r && r.ok === false) return r;
        continue;
      }
      const free = await freeDiskGb();
      if (lives.has(id)) continue;
      const known = !!data.machines[id];
      if (known && data.machines[id].tookDisk && free >= config.diskHardFloorGb * 2) delete data.machines[id].tookDisk;
      if (free < config.diskHardFloorGb || (known && data.machines[id].tookDisk) || (!known && free < config.diskFloorGb)) return { ok: false, why: "disk" };
      if (!known && Object.keys(data.machines).length >= config.maxComputers) return { ok: false, why: "accounts" };
      if (admit(id)) { wake(id); continue; }
      joinLine(id);
      if (left > 0) await within(makeRoom().catch(() => {}), Math.min(left, 25_000), null);
      serveLine();
      if (lives.has(id) || admit(id)) continue;
      return { ok: false, why: "full", place: placeOf(id) };
    }
  }
  /** Its address only if it is awake now (a look never wakes it, nor keeps it awake). */
  const peek = (id) => { const l = lives.get(id); return l && l.state === "awake" ? { url: l.url, key: data.machines[id].key } : null; };

  // ── THE REGULAR LOOK ──
  let looking = null;
  const sweep = () => (looking ||= look().finally(() => { looking = null; }));
  /**
   * THIS MACHINE'S DISK IS NEVER FILLED BY ONE (2026-12-24). The computers' disks together may be bigger than this machine's, and
   * a full one breaks every other computer's files. So while there is still twice the last reserve, the awake one that took
   * the most since it woke is closed, and starts again only when there is room; the others go on.
   */
  const usedGb = (rec) => (driver.usedGb ? driver.usedGb(rec) : 0);
  async function keepDisk() {
    if ((await freeDiskGb()) >= config.diskHardFloorGb * 2) return;
    const grew = [...lives].filter(([, l]) => l.state === "awake").map(([id, l]) => ({ id, gb: usedGb(data.machines[id]) - (l.diskAt || 0) })).sort((a, b) => b.gb - a.gb)[0];
    if (!grew || grew.gb < GREW_GB) return;
    log(data.machines[grew.id].name + " took " + Math.round(grew.gb) + " GB and the disk is nearly full: closed until there is room");
    data.machines[grew.id].tookDisk = true;
    await alone(grew.id, () => {}, { force: true, off: "close" });
  }
  async function look() {
    await keepDisk();
    for (const [id, live] of [...lives]) {
      if (live.state !== "awake") continue;
      const rec = data.machines[id];
      if (!(await driver.alive(rec).catch(() => false))) {
        if (lives.get(id) !== live || live.state !== "awake") continue;
        log(rec.name + " stopped by itself"); lives.delete(id); rec.awake = false; save(); continue;
      }
      const seen = live.lastUsed;
      if (live.inflight) continue;
      const hold = holdDecision(await busyOf(id, live)).hold;
      if (hold && now() - live.asked > HELD_MOST_MS) { log(rec.name + " says it is busy, for longer than anything may take: asleep"); await toSleep(id, seen); continue; }
      if (hold) { if (live.lastUsed === seen) live.lastUsed = now(); continue; }
      const after = data.line.some((x) => !x.until) ? config.yieldIdleSeconds * 1000 : config.idleMinutes * 60_000;
      if (now() - seen >= Math.min(after, config.idleMinutes * 60_000)) await toSleep(id, seen);
    }
    serveLine();
  }

  // ── ONE AT A TIME ON ONE COMPUTER (an update, a reset, a copy): nothing starts it meanwhile. ──
  async function alone(id, fn, { force = false, off = "sleep" } = {}) {
    const rec = data.machines[id];
    if (!rec) return { ok: false, why: "none" };
    let live = lives.get(id);
    if (live && live.state !== "awake") { await live.done; live = lives.get(id); }
    if (live && live.state === "awake") {
      const seen = live.lastUsed;
      if (!force && (live.inflight || holdDecision(await busyOf(id, live)).hold)) return { ok: false, why: "busy" };
      if (lives.get(id) !== live || live.state !== "awake" || (!force && live.lastUsed !== seen)) return { ok: false, why: "busy" };
    } else if (live) return { ok: false, why: "busy" };
    const was = live || { memoryMb: 0, inflight: 0, lastUsed: now(), url: "" };
    was.state = "held";
    lives.set(id, was);
    let out;
    was.done = (async () => {
      try {
        if (live) await (off === "kill" ? driver.kill(rec) : off === "close" ? driver.close(rec) : driver.sleep(rec));
        rec.awake = false;
        out = { ok: true, ...((await fn(rec)) || {}) };
      } catch (e) { out = { ok: false, why: "error", say: String(e.message).slice(0, 300) }; if (live) await driver.kill(rec).catch(() => {}); }
      if (lives.get(id) === was) lives.delete(id);
      save(); serveLine();
    })();
    await was.done;
    return out;
  }
  // (Closed well, so its browser writes its sign-ins down; only "recover", for one that is stuck, is stopped hard.)
  const HOW = { update: { force: false, off: "close" }, recover: { force: true, off: "kill" }, reset: { force: true, off: "close" } };
  /**
   * "update": the newest system, everything kept · "recover": stopped hard, its disk checked, started afresh · "reset": a new
   * computer with its work folder and its browser's sign-ins kept, everything else gone.
   */
  const renew = (id, how) => (HOW[how] ? alone(id, (rec) => driver.renew(rec, how), HOW[how]) : Promise.resolve({ ok: false, why: "error", say: "no such thing to do" }));
  /** A computer that is not wanted any more: it, its disk and its place in line. */
  async function erase(id) {
    leaveLine(id);
    if (!data.machines[id]) return { ok: true };
    return alone(id, async (rec) => { await driver.remove(rec); delete data.machines[id]; }, { force: true, off: "kill" });
  }

  /** A copy put back: the computer is made if this host has none for it yet. */
  async function putBack(id, fn) {
    const refused = sizeOf(id) ? driver.refuse(partsOf(id).account) : "this host has no such kind of computer";
    if (refused) return { ok: false, why: "not-allowed", say: refused };
    if (!data.machines[id] && Object.keys(data.machines).length >= config.maxComputers) return { ok: false, why: "accounts" };
    const rec = record(id);
    if (!rec.made) { await driver.create(rec); rec.made = true; }
    save();
    return alone(id, fn, { force: true, off: "kill" });
  }

  /** AFTER A RESTART OF THIS PROGRAM (or a crash, or the power going): what still runs is taken over, the rest is asleep. */
  async function start({ freeMb = null } = {}) {
    const running = new Set((await driver.list()).filter((x) => x.running).map((x) => x.name));
    // THE MEMORY THIS MACHINE REALLY HAS is looked at when no computer runs yet; kept for a restart of this program alone, when
    // those that run hold some of it.
    if (freeMb !== null) {
      if (!running.size || !data.memory || data.memory.asked !== config.totalMemoryMb) data.memory = { asked: config.totalMemoryMb, mb: memoryWeHave(config, freeMb) };
      limit = data.memory.mb;
    }
    for (const rec of Object.values(data.machines)) {
      if (!running.delete(rec.name)) { rec.awake = false; continue; }
      const url = await driver.address(rec).catch(() => null);
      const well = url && (await within(Promise.resolve(askBusy({ url, key: rec.key })).catch(() => null), BUSY_MS, null));
      if (!well) { log(rec.name + " runs but does not answer: stopped"); await driver.kill(rec).catch(() => {}); rec.awake = false; continue; }
      lives.set(rec.id, { state: "awake", memoryMb: rec.memoryMb, url, lastUsed: now(), asked: now(), diskAt: usedGb(rec), inflight: 0, done: null });
      rec.awake = true; log(rec.name + " was still running");
    }
    // (One this host has no record of is nobody's.)
    for (const name of running) { log(name + " is not in the records: stopped"); await driver.kill({ name }).catch(() => {}); }
    data.line = data.line.filter((x) => sizeOf(x.id)); // (a kind no longer in the settings)
    for (const x of data.line) delete x.until;
    save();
    serveLine();
  }

  return {
    get, peek, sweep, start, renew, erase, alone, putBack, toSleep, serveLine, makeRoom,
    look: (id) => { const l = lives.get(id); return { state: l ? l.state : data.machines[id] ? "asleep" : "none", place: placeOf(id), ...(data.machines[id] && data.machines[id].image && data.machines[id].image !== driver.image() ? { old: true } : {}) }; },
    ids: () => Object.keys(data.machines),
    /** An account's computers, of every kind. */
    idsOf: (who) => Object.values(data.machines).filter((m) => m.account === who).map((m) => m.id),
    get limitMb() { return limit; },
    /** Who may start right now (kept places, and those awake): told to the Worker with each tick. */
    ready: () => [...new Set([...kept().map((x) => x.id), ...[...lives].filter(([, l]) => l.state === "awake").map(([a]) => a)])],
    status: () => ({ totalMemoryMb: limit, ...(limit < config.totalMemoryMb ? { wantedMemoryMb: config.totalMemoryMb } : {}), usedMemoryMb: usedMb(), awake: [...lives.values()].filter((l) => l.state === "awake").length, waiting: data.line.filter((x) => !x.until).length, computers: Object.values(data.machines).map((m) => ({ name: m.name, id: m.id, kind: m.kind, memoryMb: m.memoryMb, state: lives.has(m.id) ? lives.get(m.id).state : "asleep",
      // (`image`: the system it last started with, and whether a newer one waits for its next start. `code`: see noteCode; as it was last seen, when asleep.)
      image: String(m.image || "").replace(/^sha256:/, "").slice(0, 16) || "none yet", ...(m.image && m.image !== driver.image() ? { newerImage: true } : {}), ...(m.code ? { code: lives.has(m.id) ? m.code : { ...m.code, running: undefined } } : {}) })) }),
  };
}
