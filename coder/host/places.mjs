// THE HOST'S PLACES (2026-12-25). Only `maxComputers` computers have a disk and a link ready on this machine, and a place used to be
// its account's for ever: once ten had one, the eleventh was refused. Now the computer unused for longest is PUT AWAY when
// somebody else needs its place: an encrypted copy of its whole disk (backup.mjs), and it comes back as it was on its next use.
//
// NOTHING IS EVER LOST BY IT. A place is freed only
//   - for a computer that is asleep, that said it had nothing going on and nothing unsaved when it was last asked, and that
//     nobody used for `awayAfterMinutes`;
//   - once its copy was read back from the disk, opened with the key and found the same;
//   - once the record that names the copy is written down. Only then does its disk go.
// PLACES TAKE TURNS TOO: once somebody has waited `turnMinutes` for a place and none is unused for that long, the place of one that is
// asleep, with everything saved, is given on, also when whoever has it waits for a new turn itself, but came later.
// Whoever has it and comes back while the copy is made gets it at once: the copy is dropped. The copy itself goes only after
// the computer has come back and started. A power cut anywhere between leaves the disk, or the copy, or both.
//
// Its record: { slot: 0, made: false, away: { file, at, bytes, gb } }; `leaving`: the copy counts, the disk is on its way out.
import { lstatSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { copyBack, writeCopy, KEY_MIN } from "./backup.mjs";
import { machineName } from "./store.mjs";

const DAY = 24 * 60 * 60 * 1000;
/** After a copy that failed (no room, a damaged disk), or one that would not come back: not again before this long. */
export const AGAIN_AWAY_MS = 60 * 60 * 1000, AGAIN_BACK_MS = 5 * 60 * 1000;
const FILE = /^(gl-[0-9a-f]{20})-(\d+)\.glbak(\.part)?$/;
export const awayDirOf = (config) => config.awayDir || join(config.dataDir, "away");

export function makePlaces({ config, driver, store, data, lives, alone, record, sizeOf, freeDiskGb, now, log, save, onRoom, after, nudge, pass }) {
  const dir = awayDirOf(config), max = config.maxComputers;
  const canCopy = () => typeof pass === "string" && pass.trim().length >= KEY_MIN;
  const all = () => Object.values(data.machines);
  const has = (id) => !!data.machines[id] && data.machines[id].slot > 0;
  // (A disk this host's records don't know, after they were lost: never written over; its account gets it back when it comes.)
  const holders = () => (driver.holders ? driver.holders() : []).filter((h) => h.slot >= 1 && h.slot <= max);
  const taken = () => new Set([...all().map((m) => m.slot).filter((s) => s > 0), ...holders().map((h) => h.slot)]);
  const free = () => max - [...taken()].filter((s) => s <= max).length;
  function nextSlot(name) {
    const own = holders().find((h) => h.name === name);
    if (own) return own.slot;
    const t = taken(); let slot = 1; while (t.has(slot)) slot++;
    return slot;
  }
  const files = () => { try { return readdirSync(dir).map((f) => ({ f, m: FILE.exec(f) })).filter((x) => x.m); } catch { return []; } };
  /** What a new record starts with, when this machine still has that computer's disk or its copy (the records were lost). */
  function found(name) {
    // (An empty one was half way back from its copy.)
    const here = holders().find((h) => h.name === name), empty = here && driver.usedGb && driver.usedGb({ slot: here.slot }) <= 0.01 && files().some((x) => x.m[1] === name && !x.m[3]);
    if (here && !empty) { log(name + " has a disk here already: used again"); return { made: true }; }
    const f = files().filter((x) => x.m[1] === name && !x.m[3]).sort((a, b) => Number(a.m[2]) - Number(b.m[2])).pop();
    if (!f) return {};
    log(name + " has a copy here already: brought back");
    return { away: { file: f.f, at: Number(f.m[2]), bytes: statSync(join(dir, f.f)).size, gb: 0 } };
  }

  // ── PUTTING ONE AWAY ──
  let parking = null, making = null, turning = "";
  /** Who waits for a place, the first first. */
  const waiting = () => data.line.filter((x) => !has(x.id) && !lives.has(x.id)).sort((a, b) => a.at - b.at);
  const usedAt = (m) => m.usedAt || m.sleptAt || m.at || 0;
  const blank = (m) => !m.made && !m.away && !(driver.usedGb && driver.usedGb(m) > 0.01);
  /** Who could give its place, the best first; `ms`: unused for at least so long. */
  function candidates(ms = config.awayAfterMinutes * 60_000) {
    const t = now(), waits = new Set(data.line.map((x) => x.id));
    return all().filter((m) => m.slot > 0 && !m.leaving && !lives.has(m.id) && !waits.has(m.id))
      .filter((m) => blank(m) || (canCopy() && m.made && t - usedAt(m) >= ms && !(t - (m.awayFailed || 0) < AGAIN_AWAY_MS) && (m.quiet === "yes" || (m.quiet === "background" && t - usedAt(m) >= DAY))))
      .sort((a, b) => Number(blank(b)) - Number(blank(a)) || usedAt(a) - usedAt(b));
  }
  /** When everybody is here all the time: who gives its place to the one who has waited longest for one, its last use the oldest first. */
  function turns() {
    const t = now(), first = waiting()[0];
    if (!first || !canCopy() || t - first.at < config.turnMinutes * 60_000) return [];
    return all().filter((m) => { const x = data.line.find((y) => y.id === m.id); return m.slot > 0 && m.made && !m.leaving && !lives.has(m.id) && m.quiet === "yes" && !(t - (m.awayFailed || 0) < AGAIN_AWAY_MS) && (!x || (!x.until && x.at > first.at)); }).sort((a, b) => usedAt(a) - usedAt(b));
  }
  /** The disk goes, and the place is free. (Said again after a power cut: the copy is whole by then.) */
  async function leave(m) {
    await driver.remove(m);
    if (!m.leaving) return; // (done by somebody else meanwhile)
    const slot = m.slot;
    m.slot = 0; m.made = false; delete m.leaving;
    // (Not written down, and the place would be somebody else's after a power cut: it stays this one's until it is.)
    try { store.save(); } catch (e) { m.slot = slot; m.leaving = true; throw e; }
  }
  async function park(m) {
    const r = await alone(m.id, async (rec) => {
      if (blank(rec)) { await driver.remove(rec); delete data.machines[rec.id]; return { blank: true }; }
      const gb = Math.ceil((driver.usedGb && driver.usedGb(rec)) || 0);
      if ((await freeDiskGb()) < gb + config.diskHardFloorGb * 2) throw new Error("no room on the disk for its copy");
      const stop = parking = new AbortController(); stop.id = rec.id;
      const at = now(), file = join(dir, rec.name + "-" + at + ".glbak"), before = rec.away;
      try {
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        const bytes = await writeCopy({ driver, rec, file, pass, signal: stop.signal });
        if (stop.signal.aborted) throw new Error("wanted again");
        parking = null; // (from here on it is not called back)
        rec.away = { file: rec.name + "-" + at + ".glbak", at, bytes, gb }; rec.leaving = true;
        try { store.save(); } catch (e) { if (before) rec.away = before; else delete rec.away; delete rec.leaving; throw e; }
      } catch (e) { rmSync(file, { force: true }); throw stop.signal.aborted ? new Error("wanted again") : e; } finally { parking = null; }
      if (before) rmSync(join(dir, before.file), { force: true });
      await leave(rec);
      return { bytes: rec.away.bytes };
    });
    if (r.ok) log(m.name + (r.blank ? " was never used: its place is free" : " put away (" + Math.round(r.bytes / 1048576) + " MB, checked): its place is free"));
    else if (r.say === "wanted again") log(m.name + " is wanted again: not put away");
    else { m.awayFailed = now(); log(m.name + " was not put away, nothing changed: " + (r.say || r.why)); save(); }
    return r.ok;
  }
  /** One place freed, if one can be. One at a time: whoever asks meanwhile waits for the same. */
  const make = (ms) => (making ||= (async () => {
    for (const m of candidates(ms)) if (await park(m)) return true;
    if (ms === undefined) for (const m of turns()) { turning = m.id; try { if (await park(m)) return true; } finally { turning = ""; } }
    // (Work that was never saved keeps a computer's place. The one unused for longest is woken once a day, so that the website can save it.)
    const t = now(), m = canCopy() && all().filter((x) => x.slot > 0 && x.made && !x.leaving && sizeOf(x.id) && x.quiet !== "yes" && !lives.has(x.id) && t - usedAt(x) >= config.awayAfterMinutes * 60_000 && !(t - (x.nudgedAt || 0) < DAY)).sort((a, b) => usedAt(a) - usedAt(b))[0];
    if (m && nudge(m.id)) { m.nudgedAt = t; log(m.name + " is woken to see that its work is saved: its place is wanted"); save(); }
    return false;
  })().finally(() => { making = null; }));
  /** Whoever has it is back: the copy stops, and it is theirs at once. */
  const cancel = (id) => { if (parking && parking.id === id && turning !== id) parking.abort(); };

  // ── BRINGING ONE BACK ──
  /** Why one that is put away can't come back now, or null. (Looked at before it gets a place: it would hold that for nothing.) */
  function cantBring(rec) {
    if (!canCopy()) return { ok: false, why: "error", say: "GLOOPY_BACKUP_KEY is missing: a computer that was put away can't come back without it" };
    if (now() - (rec.backFailed || 0) < AGAIN_BACK_MS) return { ok: false, why: "error", say: "it did not come back a moment ago: tried again in a few minutes" };
    return null;
  }
  /** Its files put in its new place, in the background; an answer only when it can't be tried now. */
  function bring(id) {
    const rec = data.machines[id], no = cantBring(rec);
    if (no) return no;
    const live = { state: "held", back: true, memoryMb: 0, inflight: 0, lastUsed: now(), since: now(), url: "", left: false, done: null }, t0 = now();
    lives.set(id, live);
    live.done = (async () => {
      let out = { ok: true };
      try {
        await driver.create(rec);
        await copyBack({ driver, rec, file: join(dir, rec.away.file), pass });
        if (rec.renewLater) { await driver.renew(rec, rec.renewLater); delete rec.renewLater; }
        rec.made = true; delete rec.backFailed; delete rec.leaving; // (its place counts again: look() would take it away)
        store.save();
        log(rec.name + " is back in its place, after " + Math.round((now() - t0) / 1000) + " s");
      } catch (e) {
        log(rec.name + " did not come back (its copy is kept): " + e.message);
        out = { ok: false, why: "error", say: String(e.message).slice(0, 300) };
        rec.made = false; rec.backFailed = now();
        await driver.remove(rec).then(() => { rec.slot = 0; }, () => {}); save();
      }
      lives.delete(id); after();
      if (live.left) onRoom([id]);
      return out;
    })();
    return null;
  }
  /** It came back and started (or a copy was put in its place): the one it was put away in is not needed any more. */
  function backWell(rec) {
    if (!rec.away || rec.leaving) return;
    const was = rec.away; delete rec.away;
    try { store.save(); } catch { rec.away = was; return; }
    rmSync(join(dir, was.file), { force: true });
  }

  /** A free place for whoever asks now, when nobody was in line for one before. */
  function take(id) {
    const mine = data.line.find((x) => x.id === id);
    if (data.line.some((x) => x.id !== id && !has(x.id) && !lives.has(x.id) && (!mine || x.at < mine.at))) return false;
    if (free() < 1 && !holders().some((h) => h.name === machineName(id))) return false;
    record(id); save();
    return true;
  }
  /** Free places go to whoever waits, first come first served; one that was put away starts on its way back. */
  function give() {
    for (const x of data.line) {
      if (has(x.id) || lives.has(x.id)) continue;
      if (free() < 1 && !holders().some((h) => h.name === machineName(x.id))) continue;
      const rec = data.machines[x.id];
      if (rec && rec.away && !rec.made && cantBring(rec)) continue;
      record(x.id); save();
      if (rec && rec.away) bring(x.id);
    }
  }
  function look() {
    for (const m of all()) if (m.leaving && m.slot > 0 && !lives.has(m.id)) leave(m).catch(() => {});
    if (data.line.some((x) => !has(x.id) && !lives.has(x.id)) && free() < 1) return void make().then((got) => { if (got) after(); }, () => {});
    // (A place kept free ahead, from one unused for weeks, so the next new person doesn't wait for a copy.)
    if (config.awayAfterDays > 0 && free() < 1 && !making && candidates(config.awayAfterDays * DAY).length) make(config.awayAfterDays * DAY).catch(() => {});
  }
  /** After a restart: what was half way is finished, or as it was before. */
  async function start() {
    const copies = new Map(files().filter((x) => !x.m[3]).sort((a, b) => Number(a.m[2]) - Number(b.m[2])).map((x) => [x.m[1], x]));
    for (const m of all()) {
      if (lives.has(m.id)) continue;
      // (The records may be one step behind, when the last ones could not be read: what is on this disk counts.)
      const at = driver.holders ? driver.holders().find((h) => h.name === m.name) : null, copy = copies.get(m.name);
      if (m.away && !(copies.has(m.name) && files().some((x) => x.f === m.away.file)) && at) { log(m.name + " is in its place: its records said it was put away"); delete m.away; delete m.leaving; m.slot = at.slot; m.made = true; continue; }
      if (driver.holders && m.made && !m.away && !at && copy) { log(m.name + " was put away: its records said it was in its place"); Object.assign(m, { slot: 0, made: false, away: { file: copy.f, at: Number(copy.m[2]), bytes: statSync(join(dir, copy.f)).size, gb: 0 } }); continue; }
      if (m.leaving) await leave(m).catch((e) => log(m.name + ": " + e.message));
      // (Half way back: its copy is whole, what is in its place is not.)
      else if (m.away && m.slot > 0 && !m.made) await driver.remove(m).then(() => { m.slot = 0; }, (e) => log(m.name + ": " + e.message));
    }
    const known = new Map(all().map((m) => [m.name, m]));
    // (Half-written copies, and old ones of a computer whose disk or newer copy is here. One nobody knows is left alone.)
    for (const { f, m } of files()) { const rec = known.get(m[1]); if (m[3] || (rec && (rec.away ? rec.away.file !== f : rec.made && rec.slot > 0))) rmSync(join(dir, f), { force: true }); }
    save();
  }

  return {
    has, free, nextSlot, found, take, give, /** Its place is being given on: it waits like everybody. */ givingOn: (id) => turning === id && !!parking, make, cancel, bring, cantBring, leave, backWell, look, start, candidates,
    holder: (name) => holders().find((h) => h.name === name) || null,
    /**
     * Every copy of that computer goes, whole or half written, up to `at`. False: `file` should be there and is not, on a disk of its own
     * that is not connected.
     */
    wipe(name, file = "", at = Infinity) {
      const mine = files().filter((x) => x.m[1] === name && Number(x.m[2]) <= at);
      if (file && config.awayDir && !mine.some((x) => x.f === file)) return false;
      for (const { f } of mine) if (!lstatSync(join(dir, f)).isDirectory()) rmSync(join(dir, f));
      return true;
    },
    /** The copy of one that is put away: { file, at }, or null. */
    awayFile: (id) => { const m = data.machines[id]; return m && m.away && !m.made ? { file: join(dir, m.away.file), at: m.away.at } : null; },
    count: () => ({ most: max, free: Math.max(0, free()), away: all().filter((m) => m.away && !m.made).length }),
  };
}
