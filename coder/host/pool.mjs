// GLOOPY'S HOST: THE COMPUTERS (2026-12-24), one of each kind for each account: which are awake, whose turn it is, and when each sleeps.
// It knows nothing of Docker or Firecracker; a driver (driver-container.mjs, driver-microvm.mjs) does the work:
//
//   refuse(account) → "" or why this driver doesn't serve it      image() → what a computer started now would run
//   create(m)  start(m) → { url }  sleep(m)  close(m) (well, nothing remembered)  kill(m)  alive(m)  address(m) → url or null  list() → [{ name, running }]
//   renew(m, how)  remove(m)  copyOut(m, stream)  copyIn(m, stream)  hasImage(id)  holders() → [{ slot, name }]  tidy(m)
//
// MEMORY IS NEVER PROMISED TWICE. A computer counts with its full size from the moment it starts until it is asleep, and so
// does a place kept for somebody. When the next one doesn't fit, it waits in line: first come, first served, one
// place each, kept over a restart. Somebody waiting makes idle computers go to sleep after a minute instead of ten, the one
// unused for longest first. A freed place is kept for the first in line for two minutes, and `onRoom` tells the Worker.
//
// EVERYBODY GETS A TURN (2026-12-25). While somebody waits, a computer that has been awake for `turnMinutes` goes to sleep as soon as
// its job is done, and takes its place at the end of the line: the next job of whoever has it waits like everybody's. That holds while
// another job of its own still runs too (2026-12-29): several chats whose jobs overlap would never be done.
//
// PLACES (places.mjs, 2026-12-25): only maxComputers have a disk ready here. When one more is needed, the one unused for
// longest is put away as a checked, encrypted copy, and comes back whole on its next use.
//
// A NEW SYSTEM THAT DOES NOT START (2026-12-25) never keeps a computer off: it goes on with the one it had, and when two did not start
// with it and none did, nobody gets it.
//
// NEVER ASLEEP DURING A JOB: each computer is asked (its /busy) before it is put to sleep, with the same rules Coder's
// cloud computers had (src/coder-watch.mjs holdDecision).
import { holdDecision, HOLD_MAX_MS, BG_HOLD_MS, bgHoldFor, BG_MAX_CAP_MS } from "../src/coder-watch.mjs";
import { machineName, partsOf, newKey } from "./store.mjs";
import { DEFAULTS, memoryWeHave } from "./config.mjs";
import { makePlaces } from "./places.mjs";
import { makeDisks } from "./disks.mjs";

const PRACTICE = "~practice"; // (no account's id has this sign)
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
/** The clock here moved this much more, or less, than time passed: it was set, or this machine slept (sameTime). */
export const CLOCK_JUMP_MS = 2000;
/** A system a computer did not start with is tried again with it after this long. */
export const RETRY_IMAGE_MS = 24 * 60 * 60 * 1000;
/** A place kept for somebody the website could not be told of yet (its tick is still busy) is kept no longer than this. */
export const UNTOLD_MS = 10 * 60_000;
const within = (p, ms, late) => { let t; return Promise.race([p, new Promise((ok) => { t = setTimeout(() => ok(late), ms); })]).finally(() => clearTimeout(t)); };

export function makePool({ config, driver, store, freeDiskGb, askBusy, now = Date.now, steady = () => performance.now(), log = () => {}, onRoom = () => {}, onEnded = () => {}, pass = "" }) {
  const { data } = store;
  // whose (store.mjs partsOf) → { state: waking | awake | sleeping | held, memoryMb, url, lastUsed, inflight, done }
  const lives = new Map();
  // (Accounts deleted since this program started, and when: a request that waited all along gets no new computer.)
  const erased = new Map(); let asks = 0;
  // (Each kind has its own size: config.machines. `limit`: totalMemoryMb, or less when this machine doesn't have that much.)
  const sizeOf = (id) => { const { kind } = partsOf(id); return Object.hasOwn(config.machines, kind) ? config.machines[kind] : undefined; };
  let limit = config.totalMemoryMb;
  // (Not saved, the disk being full: tried again at each look.)
  let dirty = false;
  const save = () => { try { store.save(); dirty = false; } catch (e) { if (!dirty) log("records not saved: " + e.message); dirty = true; } };

  // ── ROOM ──
  const kept = () => data.line.filter((x) => x.until);
  const usedMb = () => [...lives.values()].reduce((s, l) => s + l.memoryMb, 0) + kept().reduce((s, x) => s + (lives.has(x.id) ? 0 : sizeOf(x.id).memoryMb), 0);
  const placeOf = (id) => { const i = data.line.filter((x) => !x.until).findIndex((x) => x.id === id); return i < 0 ? 0 : i + 1; };
  const leaveLine = (id) => { const n = data.line.length; data.line = data.line.filter((x) => x.id !== id); if (data.line.length !== n) save(); };
  /** It waits for memory: it has a disk here, and nothing is being done with it. (One that waits for a place holds nobody up.) */
  const forMemory = (x) => !x.until && places.has(x.id) && !lives.has(x.id);
  // (THE TWO MINUTES BEGIN WHEN THE WEBSITE IS TOLD, 2026-12-29: `ready`, with the next tick. One tick that took longer, many computers being
  // started in it, and the place was gone before its owner could come, who was then behind everybody.)
  const keptStill = (x, t) => x.until > t || (x.untold > 0 && t - x.untold < UNTOLD_MS);
  /** Free places go to the first in line. Answers who got one. */
  function serveLine() {
    const got = [];
    const t = now();
    const was = data.line.length;
    data.line = data.line.filter((x) => (x.until ? keptStill(x, t) : t - x.asked < LINE_MAX_MS));
    places.give();
    for (const x of data.line) {
      if (!forMemory(x)) continue;
      // (A big one first in line is never passed by small ones that would fit: it could wait for ever.)
      if (usedMb() + sizeOf(x.id).memoryMb > limit) break;
      x.until = t + config.reserveSeconds * 1000; x.untold = t;
      got.push(x.id);
    }
    if (got.length || data.line.length !== was) save();
    if (got.length) { log("a computer is free for " + got.length + " waiting"); try { onRoom(got); } catch { /* told at the next tick */ } }
    return got;
  }
  /** May this computer start now? (No wait inside: checked and taken in one step.) */
  function admit(id) {
    const mine = data.line.find((x) => x.id === id);
    if (mine && mine.until && keptStill(mine, now())) return true;
    if (data.line.some((x) => forMemory(x) && x.id !== id && (!mine || x.at < mine.at))) return false; // (somebody is before it)
    return usedMb() + sizeOf(id).memoryMb <= limit;
  }
  function joinLine(id, more = {}) {
    const mine = data.line.find((x) => x.id === id);
    if (mine) mine.asked = now(); else data.line.push({ id, at: now(), asked: now(), ...more });
    save();
  }
  /** How it stands in the line, for whoever asked: its number, of how many, and whether it is there because its turn was over. */
  const inLine = (id) => { const x = data.line.find((y) => y.id === id); return { place: placeOf(id), ...(x && !x.until ? { of: data.line.filter((y) => !y.until).length, ...(x.turn ? { turn: true } : {}) } : {}) }; };

  /** Told to wait, so it is in the line. (Its turn may have run out in this very request, or another one of its own took it out.) */
  const waits = (id, why) => { if (!data.line.some((x) => x.id === id)) joinLine(id); return { ok: false, why, ...inLine(id) }; };

  // ── TURNS ──
  const turnOver = (id, live) => { const over = now() - live.since >= config.turnMinutes * 60_000 && data.line.some((x) => x.id !== id && forMemory(x)); if (!over) live.overAt = 0; else live.overAt ||= now(); return over; };
  /**
   * Its work still holds it. (A command left running in the background only so long after its turn: a new one could be started each time.
   * And nothing longer than a job may take, since no new job starts once the turn is over: what it says then is not so.)
   */
  const holds = (st, live, over) => { const h = holdDecision(st); return h.hold && !(over && ((h.why === "background" && now() - live.since >= config.turnMinutes * 60_000 + BG_HOLD_MS) || (live.overAt > 0 && now() - live.overAt >= BG_HOLD_MS))); };
  /** Asked for something new when its turn is over: once no job runs, it sleeps and joins the end of the line. */
  async function endTurn(id, live) {
    if (live.inflight || !turnOver(id, live)) return false;
    const seen = live.lastUsed, st = await busyOf(id, live);
    if (!st || holds(st, live, true)) return false;
    const p = toSleep(id, seen);
    if (!p) return false;
    joinLine(id, { turn: true });
    log(data.machines[id].name + " had its turn: others wait");
    await p;
    return true;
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
    // (What it was doing when last asked: only one with nothing going on is ever put away, places.mjs.)
    if (rec && st) rec.quiet = st.working > 0 || st.unsaved > 0 || st.untold > 0 ? "" : st.background > 0 ? "background" : "yes";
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
      // (A newer system waits, or its own can't be told: what a sleep would keep could not be used, so it is closed well.)
      try { await (rec.image && imageFor(rec) !== rec.image ? driver.close(rec) : driver.sleep(rec)); log(rec.name + " asleep in " + (now() - t0) + " ms"); }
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
    let want = data.line.filter(forMemory).reduce((n, x) => n + sizeOf(x.id).memoryMb, 0) - (limit - usedMb()) - [...lives.values()].filter((l) => l.state === "sleeping").reduce((n, l) => n + l.memoryMb, 0);
    const going = [...lives.values()].filter((l) => l.state === "sleeping").map((l) => l.done);
    const idle = [...lives].filter(([, l]) => l.state === "awake" && !l.inflight && now() - l.lastUsed >= config.yieldIdleSeconds * 1000).sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [id, live] of idle) {
      if (want <= 0) break;
      const seen = live.lastUsed;
      if (holds(await busyOf(id, live), live, turnOver(id, live))) continue;
      const p = toSleep(id, seen);
      if (p) { going.push(p); want -= live.memoryMb; }
    }
    await Promise.all(going);
  }

  // ── AWAKE ──
  /** Its record, with a place (a disk and a link of its own): places.mjs looked that there is one. */
  function record(id) {
    let rec = data.machines[id];
    if (!rec) rec = data.machines[id] = { id: id, ...partsOf(id), name: machineName(id), slot: 0, key: newKey(), at: now(), usedAt: now(), made: false, awake: false, ...places.found(machineName(id)) };
    if (!rec.slot) rec.slot = places.nextSlot(rec.name);
    return Object.assign(rec, sizeOf(id));
  }
  /** The system it starts with: the newest, or the one it had while the newest is known not to start (here, or at all). */
  const olderImage = (rec) => [rec.image, data.goodImage].find((x) => x && x !== driver.image() && driver.hasImage && driver.hasImage(x)) || "";
  function imageFor(rec) {
    const newest = driver.image(), h = rec.heldBack;
    const no = (data.badImages && data.badImages[newest]) || (h && h.image === newest && now() - h.at < RETRY_IMAGE_MS);
    return (no && olderImage(rec)) || newest;
  }
  async function startIt(rec) {
    const newest = driver.image(), use = imageFor(rec), t = ((data.tried ||= {})[newest] ||= { ok: 0, failed: [] });
    for (const k of Object.keys(data.tried)) if (k !== newest) delete data.tried[k];
    try {
      const r = await driver.start(rec, { image: use });
      rec.image = use;
      if (use === newest) { t.ok++; t.failed = []; data.goodImage = newest; delete rec.heldBack; if (data.badImages) delete data.badImages[newest]; }
      return r;
    } catch (e) {
      const old = use === newest && olderImage(rec);
      if (!old) throw e;
      log(rec.name + " did not start with the newest system (" + e.message + "): back to the one before");
      await driver.kill(rec).catch(() => {});
      const r = await driver.start(rec, { image: old });
      rec.image = old; rec.heldBack = { image: newest, at: now(), why: String(e.message).slice(0, 200) };
      if (!t.ok && !t.failed.includes(rec.name)) t.failed.push(rec.name);
      if (!t.ok && t.failed.length >= 2) { data.badImages = { [newest]: rec.heldBack.why }; log("THE NEWEST SYSTEM DOES NOT START: every computer keeps the one before"); }
      return r;
    }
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
        const r = await startIt(rec);
        live.url = r.url; live.state = "awake"; live.lastUsed = live.asked = now(); live.diskAt = usedGb(rec);
        rec.awake = true; delete rec.failed; save(); places.backWell(rec);
        log(rec.name + " awake in " + (now() - t0) + " ms" + (r.how ? " (" + r.how + ")" : ""));
        // (Whoever asked stopped waiting for it: the Worker is told it is up.)
        if (live.left) { try { onRoom([id]); } catch { /* the tick */ } }
        return { ok: true };
      } catch (e) {
        log(rec.name + " did not start: " + e.message);
        await driver.kill(rec).catch(() => {});
        // (Kept until it starts well, 2026-12-29: `gloopy-host health` said "all is well" while one person's computer never started.)
        rec.failed = { at: now(), first: (rec.failed && rec.failed.first) || now(), times: ((rec.failed && rec.failed.times) || 0) + 1, why: String(e.message).slice(0, 200) };
        lives.delete(id); rec.awake = false; save();
        serveLine();
        return { ok: false, why: "error", say: String(e.message).slice(0, 300) };
      }
    })();
    return live;
  }
  /**
   * THE COMPUTER, AWAKE: { ok: true, url, key, end() } (call `end` when the request is over), or { ok: false, why }:
   * "full" (with `place` in line, `of` how many, `turn` when it had its turn) · "starting" · "back" (it was put away, and is on its
   * way back) · "disk" · "accounts" (no place for its disk now, with `place` in line) · "not-allowed" · "error" (`say`).
   * `begun`: part of something already let in (a job right after it was asked for), so a turn does not end between the two. `job`: asked
   * for a new job: with its turn over it waits in line, also while an earlier job still runs.
   */
  async function get(id, { waitMs = config.startSeconds * 1000, begun = false, job = false } = {}) {
    const refused = sizeOf(id) ? driver.refuse(partsOf(id).account) : "this host has no such kind of computer";
    if (refused) return { ok: false, why: "not-allowed", say: refused };
    if (sizeOf(id).memoryMb > limit) return { ok: false, why: "error", say: "this machine does not have enough free memory for one such computer" };
    const until = now() + waitMs, ask = ++asks, gone = () => erased.get(partsOf(id).account) > ask;
    for (;;) {
      if (gone()) return { ok: false, why: "error", say: "its account was deleted" };
      const live = lives.get(id);
      if (live && live.state === "awake") {
        if (!begun && (await endTurn(id, live))) continue;
        if (live.state !== "awake" || lives.get(id) !== live) continue;
        if (job && turnOver(id, live)) { joinLine(id, { turn: true }); return { ok: false, why: "full", ...inLine(id) }; }
        if (job) leaveLine(id); // (nobody waits any more: neither does it)
        live.inflight++; live.lastUsed = live.asked = now(); live.nudged = false;
        const rec = data.machines[id];
        rec.usedAt = now(); rec.quiet = "";
        let over = false;
        return { ok: true, url: live.url, key: rec.key, end() { if (over) return; over = true; live.inflight--; live.lastUsed = now(); } };
      }
      const left = until - now();
      if (live) {
        if (places.givingOn(id)) { joinLine(id, { turn: true }); return { ok: false, why: "accounts", ...inLine(id) }; }
        places.cancel(id); // (being put away: not any more)
        const r = left > 0 ? await within(live.done, left, "late") : "late";
        if (r === "late") { live.left = true; return { ok: false, why: live.back ? "back" : "starting" }; }
        if (r && r.ok === false) return r;
        continue;
      }
      const free = await freeDiskGb();
      if (lives.has(id) || gone()) continue;
      const rec = data.machines[id], here = !!rec && rec.made;
      if (rec && rec.tookDisk && free >= config.diskHardFloorGb * 2) delete rec.tookDisk;
      if (free < config.diskHardFloorGb || (rec && rec.tookDisk) || (!here && free < (rec && rec.away ? config.diskHardFloorGb * 2 + (rec.away.gb || 0) : config.diskFloorGb))) return { ok: false, why: "disk" };
      // (Its copy counts and its disk was on its way out, but that went wrong: finished first, or what is done now would go with it.)
      if (rec && rec.leaving) { try { await places.leave(rec); } catch (e) { return { ok: false, why: "error", say: "its place could not be tidied yet: " + e.message }; } continue; }
      const no = rec && rec.away && !rec.made && places.cantBring(rec); if (no) return no;
      if (!places.has(id)) {
        if (places.take(id)) continue; // (a free one, and nobody before it)
        joinLine(id); serveLine();
        if (!places.has(id)) { if (left > 0) await within(places.make().catch(() => {}), Math.min(left, 25_000), null); serveLine(); }
        if (gone()) continue;
        if (!places.has(id)) return waits(id, "accounts");
        continue;
      }
      if (rec && rec.away && !rec.made) { const r = places.bring(id); if (r) return r; continue; }
      if (admit(id)) { wake(id); continue; }
      joinLine(id);
      if (left > 0) await within(makeRoom().catch(() => {}), Math.min(left, 25_000), null);
      if (gone()) continue;
      serveLine();
      if (lives.has(id) || admit(id)) continue;
      return waits(id, "full");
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
  /**
   * How big an account's own Mates' computer's disk is and has grown, for the Storage page (2026-12-28): from this machine's files, so asking never wakes it.
   * `usedGb` is left out where it can't be known (another driver; one put away before its size was noted).
   */
  const spaceOf = (m) => {
    if (m && m.kind && m.kind !== "gloopy") return {};
    const diskGb = config.machines.gloopy.diskGb, used = !m ? 0 : m.away && !m.made ? m.away.gb || null : driver.usedGb ? usedGb(m) || null : null;
    return { space: { diskGb: Math.max(diskGb, (m && m.diskGb) || 0), ...(used === null ? {} : { usedGb: Math.round(used * 1000) / 1000 }) } };
  };
  async function keepDisk() {
    if ((await freeDiskGb()) >= config.diskHardFloorGb * 2) return;
    const grew = [...lives].filter(([, l]) => l.state === "awake").map(([id, l]) => ({ id, gb: usedGb(data.machines[id]) - (l.diskAt || 0) })).sort((a, b) => b.gb - a.gb)[0];
    if (!grew || grew.gb < GREW_GB) return;
    log(data.machines[grew.id].name + " took " + Math.round(grew.gb) + " GB and the disk is nearly full: closed until there is room");
    data.machines[grew.id].tookDisk = true;
    await alone(grew.id, () => {}, { force: true, off: "close" });
  }
  // THE TIME INSIDE (2026-12-29). A computer's clock is its own: this machine sleeping, or its clock put right, does not move it. So
  // when the clock here went another way than time did, each awake computer is told the time again.
  let clockAt = now(), steadyAt = steady();
  const tellTime = () => Promise.all([...lives].filter(([, l]) => l.state === "awake").map(([id]) => Promise.resolve(driver.clock(data.machines[id])).catch((e) => log(data.machines[id].name + " was not told the time: " + e.message))));
  async function sameTime() {
    const off = now() - clockAt - (steady() - steadyAt);
    clockAt = now(); steadyAt = steady();
    if (Math.abs(off) < CLOCK_JUMP_MS || !driver.clock) return;
    log("the clock here moved by " + Math.round(off / 1000) + " s: the awake computers are told the time"); await tellTime();
  }
  async function look() {
    if (dirty) save();
    await sameTime();
    await keepDisk();
    for (const [id, live] of [...lives]) {
      if (live.state !== "awake") continue;
      const rec = data.machines[id];
      // (Only when it is said to be off: no answer is not "off", and one that still runs would be cut off at its next use.)
      if ((await driver.alive(rec).catch(() => true)) === false) {
        if (lives.get(id) !== live || live.state !== "awake") continue;
        log(rec.name + " stopped by itself"); lives.delete(id); rec.awake = false; save(); continue;
      }
      const seen = live.lastUsed;
      if (live.inflight) continue;
      const over = turnOver(id, live), hold = holds(await busyOf(id, live), live, over);
      if (hold && now() - live.asked > HELD_MOST_MS) { log(rec.name + " says it is busy, for longer than anything may take: asleep"); await toSleep(id, seen); continue; }
      if (hold) { if (live.lastUsed === seen) live.lastUsed = now(); continue; }
      // (Its turn is over, or a newer system waits for it: at once, or after a minute.)
      const newer = rec.image && imageFor(rec) !== rec.image;
      const after = over ? 0 : newer || data.line.some(forMemory) ? config.yieldIdleSeconds * 1000 : config.idleMinutes * 60_000;
      if (now() - seen >= Math.min(after, config.idleMinutes * 60_000)) await toSleep(id, seen);
    }
    serveLine();
    places.look();
  }

  // ── ONE AT A TIME ON ONE COMPUTER (an update, a reset, a copy): nothing starts it meanwhile. ──
  async function alone(id, fn, { force = false, off = "sleep" } = {}) {
    const rec = Object.hasOwn(data.machines, id) ? data.machines[id] : null;
    if (!rec) return { ok: false, why: "none" };
    places.cancel(id);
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
  const renew = (id, how) => (Object.hasOwn(HOW, how) ? alone(id, async (rec) => { delete rec.heldBack; if (rec.slot) await driver.renew(rec, how); else rec.renewLater = how; }, HOW[how]) : Promise.resolve({ ok: false, why: "error", say: "no such thing to do" }));
  /** Asleep now, whatever runs: nobody may use it for the moment (the website's list). Every file on it stays; what ran ends. */
  const rest = async (id) => (lives.has(id) ? alone(id, () => {}, { force: true }) : { ok: true });
  /** A computer that is not wanted any more: it, its disk and its place in line. */
  async function erase(id) {
    leaveLine(id);
    if (!data.machines[id]) return { ok: true };
    return alone(id, async (rec) => { if (rec.slot) await driver.remove(rec); try { if (places.wipe(rec.name, rec.away && !rec.made ? rec.away.file : "")) disks.wiped(rec.name); } catch { /* disks.mjs does it again */ } delete data.machines[id]; }, { force: true, off: "kill" });
  }
  /** AN ACCOUNT IS GONE: its computers of every kind, what they were put away in, and its nightly copies (disks.mjs). Said done only once it is written down. */
  async function eraseAccount(account) {
    const ids = [...new Set([...["gloopy", ...Object.keys(DEFAULTS.machines), ...Object.keys(config.machines)].map((k) => (k === "gloopy" ? account : account + ":" + k)), ...Object.values(data.machines).filter((m) => m.account === account).map((m) => m.id)])];
    let r = { ok: true };
    erased.set(account, ++asks);
    try { disks.note(ids.map(machineName)); } catch (e) { return { ok: false, why: "error", say: "the records can't be written (" + e.message + ")" }; }
    for (const id of ids) {
      const one = await erase(id); if (!one.ok) { r = one; continue; }
      // (A disk the records don't know, after they were lost.)
      const at = data.machines[id] ? null : places.holder(machineName(id));
      if (at) try { await driver.kill(at); await driver.remove(at); } catch (e) { r = { ok: false, why: "error", say: String(e.message).slice(0, 300) }; }
    }
    if (data.copies && Array.isArray(data.copies.left)) data.copies.left = data.copies.left.filter((x) => !ids.includes(x));
    disks.look();
    try { store.save(); } catch (e) { return { ok: false, why: "error", say: "the records can't be written (" + e.message + ")" }; }
    return r;
  }

  /** A copy put back: the computer is made if this host has none for it yet. */
  async function putBack(id, fn) {
    const refused = sizeOf(id) ? driver.refuse(partsOf(id).account) : "this host has no such kind of computer";
    if (refused) return { ok: false, why: "not-allowed", say: refused };
    if (!places.has(id) && places.free() < 1) return { ok: false, why: "accounts" };
    const rec = record(id);
    if (!rec.made) await driver.create(rec);
    // (One that was put away has its files only in that copy until this one is in place.)
    if (!rec.away) rec.made = true;
    save();
    const r = await alone(id, async (m) => { const out = await fn(m); m.made = true; delete m.leaving; return out; }, { force: true, off: "kill" });
    if (r.ok) places.backWell(rec);
    return r;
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
      if (!running.delete(rec.name)) { rec.awake = false; if (driver.tidy && rec.slot) await Promise.resolve(driver.tidy(rec)).catch(() => {}); continue; }
      const url = await driver.address(rec).catch(() => null);
      // (Three times: one that is hard at work may be slow to answer, and stopping it would end its job.)
      let well = null;
      for (let i = 0; url && !well && i < 3; i++) well = await within(Promise.resolve(askBusy({ url, key: rec.key })).catch(() => null), BUSY_MS, null);
      if (!well) { log(rec.name + " runs but does not answer: stopped"); await driver.kill(rec).catch(() => {}); rec.awake = false; continue; }
      lives.set(rec.id, { state: "awake", memoryMb: rec.memoryMb, url, lastUsed: now(), asked: now(), since: now(), diskAt: usedGb(rec), inflight: 0, done: null });
      rec.awake = true; log(rec.name + " was still running");
    }
    // (One this host has no record of is nobody's.)
    for (const name of running) { log(name + " is not in the records: stopped"); await driver.kill({ name }).catch(() => {}); }
    data.line = data.line.filter((x) => sizeOf(x.id)); // (a kind no longer in the settings)
    for (const x of data.line) { delete x.until; delete x.untold; }
    if (driver.clock) await tellTime(); // (it may have moved while this program was off)
    await places.start();
    disks.look();
    save();
    serveLine();
  }

  const places = makePlaces({ config, driver, store, data, lives, alone, record, sizeOf, freeDiskGb, now, log, save, onRoom: (ids) => { try { onRoom(ids); } catch { /* the tick */ } }, after: () => serveLine(), pass,
    /** Woken only to say whether its work is saved, when nobody waits for that memory. */
    nudge(id) { if (lives.has(id) || data.line.some(forMemory) || usedMb() + sizeOf(id).memoryMb > limit) return false; wake(id).nudged = true; return true; } });

  const disks = makeDisks({ config, data, save: () => store.save(), now, log, wipeAway: places.wipe });

  /** Memory taken for a practice computer (check.mjs, update.mjs), so it is never promised to two: true when there is room. `mb` 0: given back. */
  function lend(mb, ms = 15 * 60_000) {
    const l = lives.get(PRACTICE); if (l) { clearTimeout(l.t); lives.delete(PRACTICE); }
    if (!(mb > 0)) { serveLine(); return true; }
    if (usedMb() + mb > limit) return false;
    const t = setTimeout(() => lend(0), ms); if (t.unref) t.unref();
    lives.set(PRACTICE, { state: "held", memoryMb: mb, lastUsed: now(), inflight: 0, since: now(), t, done: null });
    return true;
  }

  return {
    lend, places, disks, eraseAccount,
    get, peek, sweep, start, renew, rest, erase, alone, putBack, toSleep, serveLine, makeRoom,
    look: (id) => { const l = lives.get(id), m = data.machines[id]; return { state: l ? (l.back ? "back" : l.state) : !m ? "none" : m.away && !m.made ? "away" : "asleep", ...inLine(id), ...(placeOf(id) ? { why: places.has(id) ? "full" : "accounts" } : {}), ...spaceOf(m), ...(data.machines[id] && data.machines[id].image && data.machines[id].image !== driver.image() ? { old: true } : {}) }; },
    ids: () => Object.keys(data.machines),
    /** An account's computers, of every kind. */
    idsOf: (who) => Object.values(data.machines).filter((m) => m.account === who).map((m) => m.id),
    get limitMb() { return limit; },
    /** Who may start right now (kept places, and those awake): told to the Worker with each tick. */
    ready: () => [...new Set([...kept().map((x) => { if (x.untold) { x.until = now() + config.reserveSeconds * 1000; delete x.untold; } return x.id; }), ...[...lives].filter(([, l]) => l.state === "awake").map(([a]) => a)])],
    status: () => ({ totalMemoryMb: limit, ...(limit < config.totalMemoryMb ? { wantedMemoryMb: config.totalMemoryMb } : {}), usedMemoryMb: usedMb(), awake: [...lives.values()].filter((l) => l.state === "awake").length, waiting: data.line.filter((x) => !x.until).length, places: places.count(), ...(disks.waits().length ? { goneCopies: disks.waits() } : {}), line: data.line.filter((x) => !x.until).map((x) => ({ id: x.id, minutes: Math.round((now() - x.at) / 60_000), waitsFor: places.has(x.id) ? "memory" : "a place" })), ...(data.badImages && data.badImages[driver.image()] ? { newestSystemBad: data.badImages[driver.image()] } : {}), recordsUnsaved: dirty, computers: Object.values(data.machines).map((m) => ({ name: m.name, id: m.id, kind: m.kind, memoryMb: m.memoryMb, state: lives.has(m.id) ? lives.get(m.id).state : m.away && !m.made ? "away" : "asleep", ...(m.heldBack ? { heldBack: m.heldBack.why } : {}), ...(m.failed ? { failed: m.failed } : {}),
      // (`image`: the system it last started with, and whether a newer one waits for its next start. `code`: see noteCode; as it was last seen, when asleep.)
      image: String(m.image || "").replace(/^sha256:/, "").slice(0, 16) || "none yet", ...(m.image && m.image !== driver.image() ? { newerImage: true } : {}), ...(m.code ? { code: lives.has(m.id) ? m.code : { ...m.code, running: undefined } } : {}) })) }),
  };
}
