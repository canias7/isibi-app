// COMPUTER CONTROL FOR THE VOICE (owner, 2026-12-17; since 2026-12-19 the voice's only: "Computer use (the screen) belongs to
// the voice only", and Coder's chats have no screen tools). The steps (computer.js CHAT_TOOL_NAMES), named by the voice's naming
// rule: each has a 2 (look2, click2, …), the names they had when the chats had the same tools. Two more are
// the voice's own: resume_computer (the person said to go on after taking the mouse) and allow_app (the person's answer to
// "Go Farther wants to use Excel. Allow?", asked out loud).
// The screen is seen through the same feed as the chats' (computer-feed.js, "frames" for this model). The voice model hears text:
// a step's answer is its words, the app in front and, for list_elements2, the buttons and fields with their positions, so it
// can click by name. Frames are not sent to the voice model yet (VOICE_PICTURES): whether xAI's voice model takes a picture in
// the conversation needs a paid check first.
"use strict";

const C = require("./computer");

const VOICE_PICTURES = false;
const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const int = (description) => ({ type: "integer", description });
const XY = { x: int("Pixels from the left of the last view."), y: int("Pixels from the top of the last view."), element: str("Or a button or field: its number or name from list_elements2.") };
const RISKY = { risky: str("Say send when this step sends a message, email or post; delete when it deletes something for good. It then waits a few seconds with a Stop.", { enum: ["send", "delete"] }) };
const fn = (name, description, properties = {}, required = []) => ({ type: "function", name, description, parameters: { type: "object", properties, required } });

const VOICE_COMPUTER_DEFS = [
  fn("look2", "Look at the screen through computer control's live feed: tells you the app in front, and whether the screen changed. With seconds, waits up to that long for it to change (an app loading). Computer control is the last resort: use the chats first.", { seconds: { type: "number", description: "Wait up to this long for the screen to change, up to 30." } }),
  fn("list_elements2", "List the buttons and fields of the app in front, with their names and positions, so you can click one by its number or name."),
  fn("click2", "Click a point or a button.", { ...XY, ...RISKY }),
  fn("double_click2", "Double-click a point or an item.", XY),
  fn("right_click2", "Right-click a point or an item.", XY),
  fn("type2", "Enter text into the app in front, where the cursor is. It is pasted, so it arrives exactly as given, and the person's clipboard is put back after. If the field then shows something else, the answer says what it shows.", { text: str("The text. A newline at the end presses Return."), clear: { type: "boolean", description: "Select all and delete what the field holds first (default false)." } }, ["text"]),
  fn("key2", "Press a key or a shortcut, like cmd+s, ctrl+c, Return or Escape.", { keys: str("The key, with modifiers joined by +."), ...RISKY }, ["keys"]),
  fn("scroll2", "Scroll at a point (or the middle of the screen).", { ...XY, direction: str("Which way.", { enum: ["up", "down", "left", "right"] }), amount: int("How far, in lines (default 5).") }, ["direction"]),
  fn("drag2", "Drag from a point to another.", { x: int("Start, from the left."), y: int("Start, from the top."), to_x: int("Drop, from the left."), to_y: int("Drop, from the top.") }, ["x", "y", "to_x", "to_y"]),
  fn("open_app2", "Open an app by its name and bring it to the front.", { name: str("The app's name, like Excel or Notes.") }, ["name"]),
  fn("show_on_screen2", "Draw a circle or an arrow on the person's screen for a few seconds, to show them something.", { ...XY, shape: str("circle or arrow.", { enum: ["circle", "arrow"] }), label: str("A few words beside it.") }),
  fn("allow_app", "The person's answer when computer control asked to use an app (you asked out loud, \"Go Farther wants to use Excel. Allow?\"): once (this time), always (for this talk), or deny.", { app: str("The app's name, as asked."), answer: str("What the person said.", { enum: ["once", "always", "deny"] }) }, ["app", "answer"]),
  fn("resume_computer", "The person took the mouse, and now says to go on: carry on using the computer."),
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

/** The voice's computer tools, answered by computer-run.js as the caller "voice". → a string for the function_call_output. */
function makeVoiceComputer(comp, { label = "Voice mode", now = () => Date.now(), helperRunning = () => false } = {}) {
  // (ONLY WHAT WAS ASKED, audit 2026-12-18: allow_app grants the app of the last "Allow?" a voice step asked, once, within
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
      if (!p && !stoppedNow && !haltedNow) return JSON.stringify({ ok: true, note: "Nothing is paused now: carry on with the next step." });
      const since = Math.max(p ? Number(p.at) || 0 : 0, stoppedNow && typeof comp.stoppedAt === "function" ? comp.stoppedAt("voice") : 0, haltedNow || 0);
      if (!spoke || spoke <= since) return JSON.stringify({ ok: false, error: SPOKE_TEXT });
      if (stoppedNow) comp.endTurn("voice");
      comp.resume("voice");
      return JSON.stringify({ ok: true });
    }
    if (name === "allow_app") {
      const p = pending;
      const named = C.cleanApp(a.app);
      if (!p || now() - p.at > ALLOW_WINDOW_MS) { pending = null; return JSON.stringify({ ok: false, error: "No app is waiting for the person's answer" + (p ? " (the question was asked too long ago)" : "") + ". Do the step again: it asks if it needs to, then ask the person out loud." }); }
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
    // (No permission gate here: the voice's Manual / Plan / Auto pick is for the chats it sends work to, and nothing could answer
    //  a held step out loud. Its own questions are the setting's "Allow?", answered by allow_app.)
    // (THE TAG AND THE BLUE EDGE ONLY WHILE THE STEP RUNS, owner-approved 2026-12-20: the voice has no turns, so after a step
    //  failed they stayed on. Every way the step ends lets go of the computer: done, failed, thrown, refused, asked. Not while the
    //  screen helper's task runs: it holds the computer between its steps and lets go itself, screen-agent.js.)
    let r;
    try { r = await comp.act("voice", C.base(name), a, { label }); }
    finally { if (typeof comp.letGo === "function" && !helperRunning()) { try { comp.letGo("voice"); } catch { /* let go */ } } }
    if (r.ask) { pending = { app: C.cleanApp(r.ask.app), at: now() }; return JSON.stringify({ ask: r.ask.question, note: "Ask the person this out loud, then call allow_app with their answer." }); }
    return JSON.stringify({ ok: !!r.ok, ...(r.ok ? { text: r.text } : { error: r.error || r.text }), ...(VOICE_PICTURES && r.image ? { _image: "data:image/jpeg;base64," + r.image.data } : {}) }).slice(0, 12000);
  }
  /** The screen helper's "Allow?" (screen-agent.js), asked out loud by the voice: allow_app answers it as its own. */
  run.expectAllow = (app, { then = "", onAnswer = null } = {}) => { pending = { app: C.cleanApp(app), at: now(), then: String(then || ""), onAnswer }; };
  /** A call that isn't a computer step (do_on_screen, continue_screen_task) ends the voice's stop the same way. */
  run.wake = (meta = {}) => wake(spokeAt(meta, now));
  return run;
}

module.exports = { VOICE_COMPUTER_DEFS, VOICE_COMPUTER_NAMES, VOICE_PICTURES, ALLOW_WINDOW_MS, SPOKE_TEXT, makeVoiceComputer };
