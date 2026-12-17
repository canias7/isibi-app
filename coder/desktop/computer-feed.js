// COMPUTER CONTROL'S SCREEN FEED (owner, 2026-12-17: "add it with the video only, not the screenshots"; "the code is built just
// different model will handel it differently"). One feed for every model. While computer control is working (a chat or the voice
// holds the computer, or a live viewer is attached) it watches the screen continuously, a few times a second, like a video:
// each tick a tiny picture of the screen (`probe`, about 64x40, cheap) is compared with the last one, and a change moves the
// feed's frame number on. Go Farther's own windows are never in it (content protection, and covered in grey in every frame).
// Two ways to hand it to a model (`feedMode`, from the model's capability flag):
//   - "frames" (Grok today): after each step, and on look, the newest frame, only when the screen changed since that caller's
//     last one (the cheap diff), shrunk to about 1372x887 (computer-shot.js).
//   - "live-video": a model that takes a real video stream gets the stream itself (`stream(fn)`: every changed frame, as it
//     comes). No model has the flag yet; it is the slot for one like Gemini Live (container/coder-model.mjs LIVE_VIDEO_MODELS).
// No pictures are kept: each frame is handed on and dropped.
"use strict";

const FPS = 3;
/** The mean difference per byte (0-255) between two probes that counts as the screen changing: a blinking cursor doesn't. */
const CHANGE_MIN = 1.5;
/** A small change that is still a change (2026-12-17, found on a real Windows screen: typing "hello from Coder" in Notepad moved
 *  the mean only 0.22 and a scroll 0.17, so the feed said "same"): this many bytes of the probe moving by CHANGE_BYTE or more. A
 *  blinking caret moved none there; a flicker moves every byte a little, not a few a lot. */
const CHANGE_BYTE = 24, CHANGE_COUNT = 6;
const FEED_MODES = Object.freeze(["frames", "live-video"]);

/** The mean absolute difference of two equal-sized byte pictures (Infinity when they can't be compared). */
function probeDiff(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}
/** Whether two probes differ enough to count as the screen changing: the mean moved (a big change), or a few bytes moved a lot
 *  (a small one: a word typed, a line scrolled). Probes that can't be compared always count. */
function probeChanged(a, b, changeMin = CHANGE_MIN) {
  const mean = probeDiff(a, b);
  if (mean >= changeMin) return true;
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) >= CHANGE_BYTE && ++n >= CHANGE_COUNT) return true;
  return false;
}
/** How a model is handed the feed: "live-video" when it takes a video stream (its capability flag), else "frames". */
const feedMode = (caps) => (caps && caps.liveVideo === true ? "live-video" : "frames");

/**
 * `probe()` → the tiny picture's bytes (any fixed size); `frame({ grid })` → the full frame { type, data, width, height, bounds }.
 * `view(who, { grid, force })` → { frame, seq } with a new frame, or { same: true, seq } when the screen hasn't changed since
 * `who` last got one. `waitChange(who, ms)` → true once it changes. `stream(fn)` → stop(): the live video.
 */
function makeFeed({ probe, frame, fps = FPS, changeMin = CHANGE_MIN, setI = setInterval, clearI = clearInterval, setT = setTimeout, clearT = clearTimeout } = {}) {
  let timer = null, seq = 0, last = null, busy = null, holders = 0;
  const seen = new Map(); // who → seq of the frame it last got
  const waiters = new Set(); // { who, ok, t }
  const viewers = new Set(); // live-video callbacks
  let lastStreamed = -1;

  let queued = null;
  /** One look at the screen: → true when it changed. Never two at once: asked while one runs, a fresh one follows it. */
  function tick() {
    if (busy) { if (!queued) queued = busy.then(() => { queued = null; return tick(); }); return queued; }
    busy = (async () => {
      let p = null;
      try { p = await probe(); } catch { p = null; }
      const changed = !!p && probeChanged(p, last, changeMin);
      if (p) last = p;
      if (changed) {
        seq++;
        for (const w of [...waiters]) if (seq > (seen.get(w.who) || 0)) { waiters.delete(w); clearT(w.t); w.ok(true); }
      }
      if (viewers.size && seq !== lastStreamed) {
        lastStreamed = seq;
        let f = null; try { f = await frame({}); } catch { f = null; }
        if (f) for (const fn of [...viewers]) { try { fn({ ...f, seq }); } catch { /* that viewer */ } }
      }
      return changed;
    })().finally(() => { busy = null; });
    return busy;
  }
  const running = () => !!timer;
  function start() { if (timer) return; timer = setI(() => { tick(); }, Math.max(50, Math.round(1000 / fps))); if (timer && typeof timer.unref === "function") timer.unref(); tick(); }
  function stop() { if (!timer) return; clearI(timer); timer = null; }
  const want = () => { if (holders > 0 || viewers.size) start(); else stop(); };

  return {
    start, stop, running, tick,
    seq: () => seq,
    /** Whether someone holds the computer (computer-run.js): the feed runs while it does. */
    hold(on) { holders = on ? 1 : 0; want(); },
    async view(who, { grid = false, force = false } = {}) {
      await tick();
      if (!force && !grid && seen.has(who) && seen.get(who) === seq) return { same: true, seq };
      const f = await frame({ grid });
      seen.set(who, seq);
      return { frame: f, seq };
    },
    waitChange(who, ms) {
      if (seq > (seen.get(who) || 0) && seen.has(who)) return Promise.resolve(true);
      return new Promise((ok) => {
        const w = { who, ok };
        w.t = setT(() => { waiters.delete(w); ok(false); }, Math.max(0, ms));
        waiters.add(w);
        start();
      });
    },
    stream(fn) {
      if (typeof fn !== "function") return () => {};
      viewers.add(fn); lastStreamed = -1; want();
      return () => { viewers.delete(fn); want(); };
    },
    viewers: () => viewers.size,
    forget(who) { seen.delete(who); for (const w of [...waiters]) if (w.who === who) { waiters.delete(w); clearT(w.t); w.ok(false); } },
  };
}

module.exports = { makeFeed, probeDiff, probeChanged, feedMode, FEED_MODES, FPS, CHANGE_MIN, CHANGE_BYTE, CHANGE_COUNT };
