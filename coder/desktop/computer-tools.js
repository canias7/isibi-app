// COMPUTER CONTROL FOR THE VOICE (owner, 2026-12-17; since 2026-12-19 the voice's only: "Computer use (the screen) belongs to
// the voice only", and Coder's chats have no screen tools).
// THE VOICE IS THE MIDDLEMAN (owner, 2026-12-20): it does no screen steps itself. Screen work goes to the screen Model
// (screen-agent.js, do_on_screen), which has its own steps. The voice keeps two answers for it, both the person's own words:
// allow_app (the person's answer to "Go Farther wants to use Excel. Allow?", asked out loud) and resume_computer (the person
// took the mouse and now says to go on).
"use strict";

const C = require("./computer");

const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const fn = (name, description, properties = {}, required = []) => ({ type: "function", name, description, parameters: { type: "object", properties, required } });

const VOICE_COMPUTER_DEFS = [
  fn("allow_app", "The person's answer when the screen Model asked to use an app (you asked out loud, \"Go Farther wants to use Excel. Allow?\"): once (this time), always (for this talk), or deny.", { app: str("The app's name, as asked."), answer: str("What the person said.", { enum: ["once", "always", "deny"] }) }, ["app", "answer"]),
  fn("resume_computer", "The person took the mouse, and now says to go on: let the screen Model carry on."),
];
const VOICE_COMPUTER_NAMES = VOICE_COMPUTER_DEFS.map((t) => t.name);

/** How long an "Allow?" asked out loud waits for allow_app: after this it must be asked again (audit 2026-12-18). */
const ALLOW_WINDOW_MS = 2 * 60_000;

/**
 * THE PERSON'S VOICE, NOT THE MODEL'S WORD (2026-12-19). allow_app and resume_computer change what computer control may do, so
 * they count only when the person spoke after the question (or after the pause): `meta.personSpokeAt`, the time (ms, this
 * computer's clock) the voice overlay last heard the person finish speaking, handed in by main.js for each call (the overlay
 * sends it with the tool call as `heardAt`). Never taken from the call's own arguments: the model writes those.
 */
const SPOKE_TEXT = "Ask the person out loud and wait for their answer.";
/** A time the person spoke, from the overlay: a number not in the future. */
const spokeAt = (meta, now) => { const t = Number(meta && meta.personSpokeAt); return Number.isFinite(t) && t > 0 && t <= now() + 1000 ? t : 0; };

/** The voice's two answers for computer control (allow_app, resume_computer), as the caller "voice". → a string for the function_call_output. */
function makeVoiceComputer(comp, { now = () => Date.now() } = {}) {
  // (ONLY WHAT WAS ASKED, 2026-12-18: allow_app grants the app of the last "Allow?" the screen Model asked, once, within
  //  ALLOW_WINDOW_MS. The voice model's word alone grants nothing: no question asked, another app, or too late is refused.)
  let pending = null; // { app, at, then?, onAnswer? }
  /** (THE VOICE'S STOP lasts until the person speaks to the voice again: the voice has no turns to end it, as a chat has. And a
   *  stop that holds everyone ends the same way, as a new message in a chat ends it.) */
  const wake = (spoke) => {
    if (typeof comp.stoppedAt === "function") { const st = comp.stoppedAt("voice"); if (st && spoke > st) comp.endTurn("voice"); }
    if (typeof comp.halted === "function") { const h = comp.halted(); if (h && spoke > h) comp.resume("voice"); }
  };
  async function run(name, args, meta = {}) {
    const a = args && typeof args === "object" ? { ...args } : {};
    delete a._personSpokeAt; delete a.personSpokeAt; delete a.heardAt;
    const spoke = spokeAt(meta, now);
    wake(spoke);
    if (name === "resume_computer") {
      const p = typeof comp.paused === "function" ? comp.paused("voice") : null;
      const stoppedNow = typeof comp.stopped === "function" && comp.stopped("voice") === true;
      const haltedNow = typeof comp.halted === "function" ? comp.halted() : 0;
      if (!p && !stoppedNow && !haltedNow) return JSON.stringify({ ok: true, note: "Nothing is paused now." });
      const since = Math.max(p ? Number(p.at) || 0 : 0, stoppedNow && typeof comp.stoppedAt === "function" ? comp.stoppedAt("voice") : 0, haltedNow || 0);
      if (!spoke || spoke <= since) return JSON.stringify({ ok: false, error: SPOKE_TEXT });
      if (stoppedNow) comp.endTurn("voice");
      comp.resume("voice");
      return JSON.stringify({ ok: true });
    }
    if (name === "allow_app") {
      const p = pending;
      const named = C.cleanApp(a.app);
      if (!p || now() - p.at > ALLOW_WINDOW_MS) { pending = null; return JSON.stringify({ ok: false, error: "No app is waiting for the person's answer" + (p ? " (the question was asked too long ago)" : "") + ". The screen Model asks when it needs to; then ask the person out loud." }); }
      if (!named || (named.toLowerCase() !== p.app.toLowerCase() && !C.appMatches(named, [p.app]))) return JSON.stringify({ ok: false, error: "The question was about " + p.app + ", not " + (named || "that") + ". Only " + p.app + " can be allowed now." });
      if (!spoke || spoke <= p.at) return JSON.stringify({ ok: false, error: SPOKE_TEXT });
      if (a.answer !== "deny" && a.answer !== "once" && a.answer !== "always") return JSON.stringify({ ok: false, error: "Give the person's answer: once, always or deny." });
      pending = null;
      // (THE SCREEN HELPER's question, 2026-12-19 (screen-agent.js): the answer goes to it, and the voice lets it carry on.)
      if (typeof p.onAnswer === "function") { try { p.onAnswer(a.answer); } catch { /* the task ended */ } }
      if (a.answer === "deny") return JSON.stringify({ ok: true, note: "Not used. " + (p.then ? "Call " + p.then + " so the screen helper knows, and tell" : "Tell") + " the person you won't use " + p.app + "." });
      comp.grant("voice", p.app, a.answer === "always" ? "chat" : "once");
      return JSON.stringify({ ok: true, note: p.then ? "Allowed. Now call " + p.then + "." : "Allowed. Do the step again now." });
    }
    return JSON.stringify({ error: "There is no tool named " + String(name).slice(0, 60) + "." });
  }
  /** The screen helper's "Allow?" (screen-agent.js), asked out loud by the voice: allow_app answers it as its own. */
  run.expectAllow = (app, { then = "", onAnswer = null } = {}) => { pending = { app: C.cleanApp(app), at: now(), then: String(then || ""), onAnswer }; };
  /** A screen call (do_on_screen, continue_screen_task) ends the voice's stop the same way. */
  run.wake = (meta = {}) => wake(spokeAt(meta, now));
  return run;
}

module.exports = { VOICE_COMPUTER_DEFS, VOICE_COMPUTER_NAMES, ALLOW_WINDOW_MS, SPOKE_TEXT, makeVoiceComputer };
