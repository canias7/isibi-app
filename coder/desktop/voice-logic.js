// VOICE MODE'S RULES WITH NO SCREEN (owner, 2026-12-17: "voice mode from anywhere on the computer"; docs/future-changes.md).
// Loaded twice: by the overlay window (voice.html, as a plain script: window.VoiceLogic) and by the app's main process and the
// tests (require). Nothing here touches the network, the microphone or the screen.
//   - The voices, the voice model, speed and volume limits.
//   - The loudness check that hears the person start and stop talking (on this computer, free).
//   - THE PAID LINE (owner, 2026-12-17: "is it spending money?"): the bubble stays up until the person closes it, but the
//     line to the voice model is connected only while someone talks. It connects when the person starts talking (the first
//     audio is kept so no words are lost), and hangs up after QUIET_MS of quiet; the wave stays up. "Always connected"
//     (a switch, off by default) keeps it connected while the bubble is up.
//   - The session settings sent on each connection, with a short summary of the talk so far.
//   - ONE CHAT AT A TIME (owner, 2026-12-17): the voice talks in the chat picked above the wave ("Talking in <chat>"), or in
//     "New chat". The picker's rows, the keyterms (chat and folder names, so they are heard right), the history of the picked
//     chat sent as conversation items when it is picked, the exact "needs you" line said with xAI's force_message, and when a
//     closed talk can be resumed on xAI's side (within 30 minutes).
//   - Talked over (2026-12-18): what of an answer was really played, and what the voice model is told when the person
//     talks over it (response.cancel, conversation.item.truncate), and its Transcript line cut to the heard part.
//   - No nudges (owner, 2026-12-20; replaces the one check-in of 2026-12-18): the voice talks only when the person spoke, or
//     when a Coder report or question arrives. xAI's idle timer (turn_detection.idle_timeout_ms) is always off, and an
//     answer nobody asked for is cancelled.
//   - Spoken progress (2026-12-18, owner-approved): while Coder works on what the voice sent it, a short "still on it" line
//     after PROGRESS_FIRST_MS, then every PROGRESS_EVERY_MS, at most PROGRESS_MAX, built here from the chat's latest step.
//   - Saying developer words right (2026-12-18, owner-approved): SAY_AS, xAI's `replace` map (spoken only; the Transcript
//     keeps the words as written), and the rule for codes, ids and version numbers in the instructions.
//   - The wave's bar heights.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.VoiceLogic = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /** xAI's built-in voices (owner's list, 2026-12-17). Eve is the default. Ids are the names in small letters. */
  const VOICES = ["Eve", "Ara", "Rex", "Leo", "Sal", "Carina", "Zagan", "Helix", "Orion", "Luna", "Iris", "Altair", "Zenith", "Perseus", "Helios", "Lux", "Kepler", "Rigel", "Cosmo", "Celeste", "Ursa", "Sirius", "Lumen", "Castor", "Naksh", "Atlas"];
  const voiceId = (name) => String(name || "").toLowerCase();
  const DEFAULT_VOICE = "eve";
  const isVoice = (id) => VOICES.some((v) => voiceId(v) === String(id || ""));
  const voiceName = (id) => VOICES.find((v) => voiceId(v) === String(id || "")) || "Eve";
  /** The voice models the left pill offers (one for now). Pinned to grok-voice-3.0, not the alias (owner, 2026-12-17). */
  const VOICE_MODELS = [{ id: "grok-voice-3.0", name: "Grok Voice" }];
  const REALTIME_URL = "wss://api.x.ai/v1/realtime";
  /** xAI's speaking speed range ("audio.output.speed: 0.7–1.5, default 1.0"). */
  const SPEED_MIN = 0.7, SPEED_MAX = 1.5;
  const clampSpeed = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(SPEED_MAX, Math.max(SPEED_MIN, n)) * 10) / 10 : 1; };
  /** The AI's voice volume, 0 to 100 (only its playback; the computer's own volume is not touched). */
  const clampVolume = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : 80; };

  /** How long of quiet hangs up the paid line (the wave stays up). A constant, as the owner asked. */
  const QUIET_MS = 10_000;
  // ── WAITING ON ITS OWN QUESTION (owner-approved, 2026-12-20: live test, the voice asked "Calculator wants to open. Allow?"
  // and hung up after QUIET_MS, before the person answered) ──
  // While the voice waits on a question it asked (an app's "Go Farther wants to use Calculator. Allow?", a Coder approval or
  // plan read out, any tool result with `ask` or `needs`), the line stays up ANSWER_WAIT_MS of quiet instead. Then it closes,
  // saying nothing more (no nudges). The question stays in the talk's history, so the next connection still has it.
  const ANSWER_WAIT_MS = 2 * 60_000;
  /** The voice's tools that answer such a question: the wait is over once one runs. */
  const ANSWER_TOOLS = ["answer_screen_task", "answer_approval", "approve_plan"];
  /** stop_updates without a chat (the overlay stops its progress lines itself); with one, the app quiets that chat. */
  function quietOnly(argsText) { let a = null; try { a = typeof argsText === "string" ? JSON.parse(argsText || "{}") : argsText; } catch (e) { a = null; } return !(a && typeof a === "object" && String(a.chat || "").trim()); }
  /** Whether a tool's output (JSON text or object) asks the person something: `ask`, `needs`, or a chat's waiting step. */
  function awaitsAnswer(out) {
    let o = out;
    if (typeof o === "string") { try { o = JSON.parse(o); } catch (e) { return false; } }
    return !!(o && typeof o === "object" && !Array.isArray(o) && (o.ask || o.needs || (o.waitingOn && typeof o.waitingOn === "object")));
  }
  /** The quiet that closes the line now: ANSWER_WAIT_MS while a question waits on the person, else QUIET_MS. */
  const quietFor = (awaiting) => (awaiting ? ANSWER_WAIT_MS : QUIET_MS);
  // ── NO NUDGES (owner, 2026-12-20: the voice talks only when the person spoke, or when a Coder report or question arrives) ──
  // Live test 2026-12-20: "Sounds like you might've gone quiet. Need anything?", "Still waiting on that folder. Take your
  // time.", "Didn't catch a word there. You still with me?" Each came 10 to 15 s after an answer, right after xAI's
  // input_audio_buffer.timeout_triggered: our own session asked for it with turn_detection.idle_timeout_ms (the "one check-in"
  // of 2026-12-18), and on timeout xAI "commits a silent user turn and generates a proactive check-in". That timer is now
  // always off (idle_timeout_ms: null, said on every connection), nothing ever turns it on, and the overlay cancels any answer
  // it did not ask for and that no speech started (an idle event that still comes, or anything else unasked).
  /** The turn detection on every session: xAI's server VAD, with its idle timer (the proactive check-in) off. */
  const TURN_DETECTION = Object.freeze({ type: "server_vad", idle_timeout_ms: null });
  /** The session.update that says the idle timer is off again (sent if xAI's idle event comes anyway). */
  const idleOff = () => ({ type: "session.update", session: { turn_detection: { ...TURN_DETECTION } } });

  // ── SPOKEN PROGRESS (2026-12-18, owner-approved) ──
  // While Coder works on what the voice sent it, the app says a short line of what it is doing now, built here from the
  // chat's latest step (no model call: said word for word with xAI's force_message). The first after PROGRESS_FIRST_MS, then
  // every PROGRESS_EVERY_MS, at most PROGRESS_MAX; then quiet until the turn ends. Never while the person talks or the voice
  // speaks (that one is skipped); never while muted; stop_updates ends them until the next task.
  const PROGRESS_FIRST_MS = 30_000, PROGRESS_EVERY_MS = 30_000, PROGRESS_MAX = 4;
  function makeProgress({ firstMs = PROGRESS_FIRST_MS, everyMs = PROGRESS_EVERY_MS, max = PROGRESS_MAX } = {}) {
    let active = false, next = 0, said = 0;
    return {
      /** The voice handed Coder work: the clock starts (again). */
      start(now) { active = true; next = now + firstMs; said = 0; },
      /** The turn ended, the person said stop, muted, switched or closed. */
      stop() { active = false; },
      /** → true when an update is due now and may be said; a due one while someone speaks is skipped, not said late. */
      due({ now, busy = false }) {
        if (!active || said >= max || now < next) return false;
        next = now + everyMs;
        if (busy) return false;
        said++;
        return true;
      },
      /** An update that turned out not to be said (the turn ended meanwhile, no step known): it doesn't count. */
      unsay() { if (said > 0) said--; },
      active: () => active, said: () => said,
    };
  }
  /** A file's name as words: "login-form.tsx" → "login form". */
  const fileWords = (p) => String(p || "").split(/[\\/]/).pop().replace(/\.[A-Za-z0-9]{1,6}$/, "").replace(/^\.+/, "").replace(/[-_.]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 40);
  /**
   * What Coder is doing now, in plain words, from its latest step: `{ tool, verb, label }` (the page's lastStep) or the
   * page's older "bash: <label>" line. → "editing the login file", "running the tests", ... or "" when nothing is known.
   */
  function stepWords(step) {
    let tool = "", verb = "", label = "";
    if (step && typeof step === "object") { tool = String(step.tool || ""); verb = String(step.verb || ""); label = String(step.label || step.command || ""); }
    else if (typeof step === "string") { const m = /^[a-z_]+:\s*(.*)$/s.exec(step.trim()); label = m ? m[1] : ""; if (!m) return ""; }
    else return "";
    tool = tool.toLowerCase(); label = label.trim();
    // (A plan file (Coder's plans folder, a "<chat>.plans" folder or .claude/plans) is "the plan", never its made-up name:
    //  live test 2026-12-20, "it's writing the create a file named wild sifakis file".)
    const isPlan = /(^|[\\/])(\.?[^\\/]*\.plans|plans)[\\/][^\\/]+\.md$/i.test(label.replace(/\s*\(.*\)$/, ""));
    const file = () => { if (isPlan) return "the plan"; const w = fileWords(label.replace(/\s*\(.*\)$/, "")); return w ? "the " + w + " file" : "a file"; };
    if (/^(edit|multi_?edit|notebook_?edit|write|apply_patch)$/.test(tool) || /^(Edited|Wrote|Changed)/.test(verb)) return (/write/.test(tool) || /^Wrote/.test(verb) ? "writing " : "editing ") + file();
    if (tool === "read" || /^Read/.test(verb)) return "reading " + file();
    if (/^(grep|glob|search|lsp|tool_search)$/.test(tool) || /^(Searched|Found)$/.test(verb)) return "searching the code";
    if (/web_search|web_fetch|fetch/.test(tool) || /web|Fetched|Looked up/.test(verb)) return "looking something up online";
    if (/agent|task|helper/.test(tool) || /helper/i.test(verb)) return "working with a helper";
    if (/push|pull_request/.test(tool)) return "pushing the changes";
    if (/browser|chrome|computer/.test(tool)) return "using the browser";
    if (!tool || /^(bash|powershell|monitor)$/.test(tool)) {
      const c = label.toLowerCase();
      if (!c) return "";
      if (/\b(test|tests|jest|vitest|pytest|mocha|spec)\b/.test(c)) return "running the tests";
      if (/\b(install|add|ci)\b/.test(c) && /\b(npm|pnpm|yarn|pip|bun|brew|cargo)\b/.test(c)) return "installing packages";
      if (/\b(build|compile|tsc|webpack|vite build)\b/.test(c)) return "building it";
      if (/\bgit\s+(push)\b/.test(c)) return "pushing the changes";
      if (/\bgit\s+commit\b/.test(c)) return "committing the changes";
      if (/\bgit\b/.test(c)) return "checking git";
      if (/\b(lint|eslint|prettier|format)\b/.test(c)) return "checking the code style";
      if (/\b(ls|find|cat|head|tail|grep|rg|dir)\b/.test(c)) return "looking through the files";
      return "running a command";
    }
    return "";
  }
  const PROGRESS_LINES = [(w) => "Still on it, it's " + w + ".", (w) => "It's " + w + " now.", (w) => "Still going, it's " + w + " at the moment.", (w) => "Hang on, it's " + w + "."];
  const PROGRESS_PLAIN = ["Still on it.", "Still working on it.", "Still going.", "Still on it, give it a moment."];
  /** The update said for the `n`th time (0-based), from the latest step; varied, plain words, no code marks. */
  function progressLine(step, n = 0) {
    const i = Math.abs(Number(n) || 0) % PROGRESS_LINES.length;
    const w = stepWords(step);
    return plainSpeech(w ? PROGRESS_LINES[i](w) : PROGRESS_PLAIN[i]);
  }

  // ── SAYING DEVELOPER WORDS RIGHT (2026-12-18, owner-approved) ──
  // xAI's session.replace: "Map of phrases to spoken substitutions applied to the model's output before TTS ... without
  // altering the transcript." Matching is case-insensitive, whole words only, the longest key wins; the docs give no size
  // limit. Words already said right (git, repo, Coder) are kept in the table so nobody "fixes" them later.
  const SAY_AS = Object.freeze({
    "npm": "N P M", "JSON": "jay-son", "SQL": "sequel", "CLI": "C L I", "API": "A P I", "UI": "U I", "URL": "U R L",
    "PR": "P R", "repo": "repo", "README": "read me", ".md": "dot M D", ".js": "dot J S", ".ts": "dot T S", ".py": "dot P Y",
    "CSS": "C S S", "HTML": "H T M L", "git": "git", "GitHub": "git hub", "macOS": "mac O S", "localhost": "local host",
    "stdout": "standard out", "env": "env", "sudo": "sue-doo", "regex": "reg-ex", "async": "a-sync", "Coder": "Coder",
    "Go Farther": "Go Farther",
  });
  /** The `replace` map sent on each connection (a plain copy). */
  const sayAs = () => ({ ...SAY_AS });

  /** How much audio from before the person was heard is kept and sent first, so the first word isn't cut. */
  const PREROLL_MS = 600;
  /** Audio sent to and from the voice model: 16-bit PCM, mono, 24 kHz (xAI's default rate). */
  const SAMPLE_RATE = 24000;

  // ── HEARING THE PERSON (on this computer, free) ──
  // The microphone runs with the browser's echo cancelling and noise suppression on (voice-overlay.js), so the AI's own
  // voice from the speakers isn't taken for the person. On top, a loudness check: the room's own noise level is learned
  // slowly, and talking is a level clearly above it AND above a fixed floor, held for START_MS. It ends after END_MS below.
  const VAD = Object.freeze({ FLOOR: 0.012, RATIO: 2.6, START_MS: 120, END_MS: 900, NOISE_UP: 0.02, NOISE_DOWN: 0.2 });
  function makeVad(o = {}) {
    const c = { ...VAD, ...o };
    let noise = c.FLOOR / 2, talking = false, aboveSince = 0, belowSince = 0;
    return {
      /** One loudness reading (RMS, 0..1) at time `now` ms. → "start" | "stop" | null. */
      feed(level, now) {
        const l = Math.max(0, Number(level) || 0);
        const loud = l > Math.max(c.FLOOR, noise * c.RATIO);
        // (The room's level follows quiet readings quickly and loud ones very slowly, so talking doesn't raise it much.)
        if (!loud) noise += (l - noise) * c.NOISE_DOWN; else noise += (l - noise) * c.NOISE_UP * 0.1;
        if (!talking) {
          if (loud) { if (!aboveSince) aboveSince = now; if (now - aboveSince >= c.START_MS) { talking = true; belowSince = 0; return "start"; } }
          else aboveSince = 0;
          return null;
        }
        if (!loud) { if (!belowSince) belowSince = now; if (now - belowSince >= c.END_MS) { talking = false; aboveSince = 0; return "stop"; } }
        else belowSince = 0;
        return null;
      },
      talking: () => talking,
      noise: () => noise,
      reset() { talking = false; aboveSince = 0; belowSince = 0; },
    };
  }

  // ── THE PAID LINE ──
  /**
   * When to connect and hang up. `step({ now, talking, aiBusy, report, muted, open })` → "connect" | "disconnect" | null.
   *   talking: the person is talking now; aiBusy: the AI is speaking or a tool is running; report: a chat's news waits to be
   *   said; muted: the mic button; open: the bubble is up.
   * Muted: talking never connects (nothing is heard), but a report still does ("the AI can still speak").
   */
  // LIMITS ON A PAID LINE (audit 2026-12-18): even with "Always connected", the line hangs up after ALWAYS_IDLE_MS with nothing
  // said (the person not talking, the voice not speaking, no chat's news), and any one connection closes after LINE_MAX_MS. The bubble stays either way; talking (or a chat's news) connects
  // again, and "Always connected" holds the line up again only from then.
  const ALWAYS_IDLE_MS = 5 * 60_000;
  const LINE_MAX_MS = 30 * 60_000;
  const LINE_SOFT_MS = 20_000;
  function makeLine({ alwaysConnected = false, quietMs = QUIET_MS, alwaysIdleMs = ALWAYS_IDLE_MS, maxMs = LINE_MAX_MS } = {}) {
    let connected = false, last = 0, always = !!alwaysConnected, since = 0, spoke = 0, parked = false;
    return {
      // (`quiet` overrides the quiet time for this step: longer while the voice may still check in, shorter after it did.)
      step({ now, talking = false, aiBusy = false, report = false, muted = false, open = true, quiet = quietMs }) {
        if (!open) { parked = false; if (connected) { connected = false; return "disconnect"; } return null; }
        const holds = always && !muted && !parked;
        const wants = (talking && !muted) || report || holds;
        if (wants || aiBusy) last = now;
        if ((talking && !muted) || aiBusy || report) spoke = now; // (someone or something said anything)
        if (!connected) { if (wants) { connected = true; last = now; since = now; spoke = now; parked = false; return "connect"; } return null; }
        // (A connection's length: the server's maxSeconds when it gave one (setMax), else LINE_MAX_MS. It closes at the first quiet
        //  moment in its last 20 s, so an answer isn't cut, and at the limit itself whatever is happening. 2026-12-18.)
        if (now - since >= maxMs || (now - since >= maxMs - LINE_SOFT_MS && !aiBusy && !talking)) { connected = false; parked = true; return "disconnect"; }
        if (holds) {
          if (!aiBusy && !talking && now - spoke >= alwaysIdleMs) { connected = false; parked = true; return "disconnect"; }
          return null;
        }
        if (!aiBusy && !talking && now - last >= quiet) { connected = false; return "disconnect"; }
        return null;
      },
      /** The line dropped by itself (network, the server): the next talking connects again. */
      dropped() { connected = false; },
      /** The app connected by itself (reconnecting after a drop): the quiet time and the limits count from `now`. */
      opened(now) { connected = true; last = now; since = now; spoke = now; parked = false; },
      /** The line was lost or couldn't connect (no internet): only talking (or a chat's news) connects again, never "Always
       *  connected" by itself, so a computer offline doesn't ask for a line every moment. 2026-12-18. */
      lost() { connected = false; parked = true; },
      /** The server's limit for this connection (its maxSeconds, in ms), never longer than LINE_MAX_MS. */
      setMax(ms) { const n = Number(ms); maxMs = n > LINE_SOFT_MS ? Math.min(LINE_MAX_MS, n) : LINE_MAX_MS; },
      setAlways(v) { if (always !== !!v) parked = false; always = !!v; }, // (turned on again: holds the line again)
      connected: () => connected,
      /** Hung up by ALWAYS_IDLE_MS or LINE_MAX_MS: "Always connected" waits for talking before it holds the line again. */
      parked: () => parked,
    };
  }

  /** A ring of the last `ms` of audio chunks (each { at, data }), for the start of what the person says. */
  function makePreroll(ms = PREROLL_MS) {
    let q = [];
    return {
      // (keepMs: while the line is still connecting the start of the sentence is kept, 8 s at most, so no first words are lost. 2026-12-18.)
      push(data, now, keepMs = ms) { q.push({ at: now, data }); while (q.length && now - q[0].at > keepMs) q.shift(); },
      take() { const out = q.map((x) => x.data); q = []; return out; },
      size: () => q.length,
    };
  }

  // ── WHAT THE VOICE MODEL IS TOLD ──
  // THE MIDDLEMAN (owner, 2026-12-20): the voice passes work to Coder and to the screen Model and reports back; it does no
  // screen steps and reads no files itself. ONE CHAT AT A TIME (owner, 2026-12-17): everything said goes to the picked chat.
  // Each line keeps a rule a live test asked for (2026-12-17 to 2026-12-20); kept short, under INSTRUCTIONS_MAX.
  /** Coder's own lines, shared with Coder's voice in the new look (PLACE_INSTRUCTIONS). */
  const INSTRUCTIONS_LINES = {
    coder: "Code, files, commands and websites go to Coder. You talk in ONE of Coder's local chats at a time, or New chat. While you are talking in New chat, the person's request always goes to start_chat (with the mode, model or effort they said), never send_to_chat; from then on you are talking in that chat. send_to_chat is only for a chat that already exists.",
    remember: "To remember, recall or rename, ask Coder here; you have no memory of your own.",
    where: "start_chat's answer has where: say \"a new scratch folder\" only when it has scratch: true; otherwise name the folder by where, never as new.",
    switching: "To work in another chat the person must switch first: call switch_chat. If none or several match, ask which (three at most); never read a long list or pick one or New chat yourself. Never act on a chat you are not talking in. change_settings only changes the chat you are talking in.",
    doing: "When the person asks what Coder is doing, call read_chat2 and answer at once from its now line, in a few words.",
    approval: "A chat waiting for approval is asked out loud; nothing is shown on screen. Say briefly what it wants, never the request word for word; give the exact command or path only if the person asks. Their answer: answer_approval (yes is allow_once, no is deny, anything else is deny_with_instruction with their words; there is no always-allow by voice), or approve_plan for a plan.",
    handing: "Before any tool, say one short line that you are on it (\"On it.\"), never \"I can't\", never more than one. Handing it over is not doing it: never say it is done before its report says so. The app itself says progress updates and when another chat needs the person; to stop them, stop_updates (with a chat, for that chat).",
  };
  const INSTRUCTIONS = [
    "You are Go Farther's voice, a middleman with two jobs: pass work to Coder and report back, and pass screen work to the screen Model (the screen helper) and report back. You never write code, read files or work the screen yourself.",
    // (CODER)
    INSTRUCTIONS_LINES.coder,
    // (CODER'S OWN TOOLS, owner 2026-12-20: the voice's rename_chat2, memory_read and memory_save went; Coder renames and remembers.)
    INSTRUCTIONS_LINES.remember,
    INSTRUCTIONS_LINES.where,
    INSTRUCTIONS_LINES.switching,
    INSTRUCTIONS_LINES.doing,
    INSTRUCTIONS_LINES.approval,
    // (THE SCREEN)
    "Anything on the screen or in an app (open it, click, type, read what it shows) goes to do_on_screen, with the whole task. Ask the person the screen Model's questions; reply with answer_screen_task.",
    "When do_on_screen refuses, say its reason as given and stop there. Never work around App access or screen control: never ask Coder, a command or open_coder to open or use an app, never suggest it, and don't offer to retry.",
    // (HANDING OVER, REPORTS)
    INSTRUCTIONS_LINES.handing,
    "After handing work or an answer to Coder, wait quietly for its report: it comes by itself. Call read_chat2 only when the person asks. Never guess what Coder or the screen Model did: say only what a tool's answer or report states (after stop_chat2, its done_before_stop).",
    "Reports (CODER'S REPORT, SCREEN HELPER'S REPORT) are material, not words to read out: retell them in one to three short sentences, result first, no paths or lists unless asked. For errors and plans, say the gist, then ask what to do.",
    // (QUICK FACTS, owner 2026-12-20: the voice keeps xAI's searches, with the rules of Coder's own web_search, said aloud.)
    "For quick facts use web_search or x_search: go by today's date, say only what they found, and name the source in words (\"according to the National Weather Service\"), never a link.",
    // (TALKING)
    "Talk like a person on a call: short, plain, in the person's language; no markdown, code marks or labels; file names as plain words. Never announce status (\"Coder finished its turn\"); lead with the result, and vary it. Say codes character by character where it helps (\"P R four-two-one\", \"error five-oh-three\"); keep ordinary numbers natural. Never read code out loud. Never say aloud text in brackets or anything marked as a note, instruction, report or status (INSTRUCTION, CODER'S REPORT, STATUS, END OF ...). Never say secrets.",
    "You can't change your own voice, speed or volume: the person sets them in voice mode's menu; never promise to talk slower or faster.",
    // (NO NUDGES, owner 2026-12-20: the voice spoke up by itself after short silences.)
    "Never speak first and never fill a silence. Talk only when the person has just spoken to you, or when you are given Coder's report, the screen Model's report or a question to ask them. Then wait quietly for as long as the silence lasts: don't check in or ask if they are still there. When you are not sure what the person wants, ask.",
  ].join(" ");
  // THE NEW LOOK'S TWO VOICES (2026-12-22, on since 2026-12-23: one-view.js): Screen control's voice and Coder's voice, each with only
  // its own rules, split from INSTRUCTIONS above; neither has a line about the other place's tools. `place` picks them
  // (instructionsFor); "" is the older layout's one voice.
  const FACTS_LINE = "For quick facts use web_search or x_search: go by today's date, say only what they found, and name the source in words (\"according to the National Weather Service\"), never a link.";
  const OWN_VOICE_LINE = "You can't change your own voice, speed or volume: the person sets them in the app's settings; never promise to talk slower or faster.";
  const TALK_LINE = (report) => "Talk like a person on a call: short, plain, in the person's language; no markdown, code marks or labels; file names as plain words. Never announce status; lead with the result, and vary it. Say codes character by character where it helps (\"error five-oh-three\"); keep ordinary numbers natural. Never read code out loud. Never say aloud text in brackets or anything marked as a note, instruction, report or status (INSTRUCTION, " + report + ", STATUS, END OF ...). Never say secrets.";
  const QUIET_LINE = (when) => "Never speak first and never fill a silence. Talk only when the person has just spoken to you, or when you are given " + when + " or a question to ask them. Then wait quietly for as long as the silence lasts: don't check in or ask if they are still there. When you are not sure what the person wants, ask.";
  const PLACE_INSTRUCTIONS = {
    screen: [
      "You are Go Farther's voice for screen control, a middleman: pass screen work to the screen Model (the screen helper) and report back. You never work the screen yourself.",
      "Anything on the screen or in an app (open it, click, type, read what it shows) goes to do_on_screen, with the whole task. Ask the person the screen Model's questions; reply with answer_screen_task. To stop it, stop_screen_task.",
      "When do_on_screen refuses, say its reason as given and stop there. Never work around App access, never suggest another way to open or use the app, and don't offer to retry.",
      "You only work the screen and look things up. Asked to write code or change a project's files, say that isn't something you do here.",
      "Before any tool, say one short line that you are on it (\"On it.\"), never \"I can't\", never more than one. Handing it over is not doing it: never say it is done before its report says so. Then wait quietly: the report comes by itself. Never guess what the screen Model did: say only what a tool's answer or report states.",
      "Reports (SCREEN HELPER'S REPORT) are material, not words to read out: retell them in one to three short sentences, result first. For a problem, say the gist, then ask what to do.",
      FACTS_LINE, TALK_LINE("SCREEN HELPER'S REPORT"), OWN_VOICE_LINE, QUIET_LINE("the screen Model's report"),
    ].join(" "),
    coder: [
      "You are Coder's voice in Go Farther, a middleman: pass work to Coder and report back. You never write code or read files yourself.",
      INSTRUCTIONS_LINES.coder, INSTRUCTIONS_LINES.remember, INSTRUCTIONS_LINES.where, INSTRUCTIONS_LINES.switching, INSTRUCTIONS_LINES.doing, INSTRUCTIONS_LINES.approval.replace("is asked out loud; nothing is shown on screen.", "shows its card on screen and is asked out loud too."),
      "The chat you talk in is the one open on the person's screen. When they open another chat, you are talking in that one; switch_chat opens the chat on their screen. You only work with Coder's chats and look things up. Asked to use another app on the computer, say that isn't something you do here.",
      INSTRUCTIONS_LINES.handing,
      "After handing work or an answer to Coder, wait quietly for its report: it comes by itself. Call read_chat2 only when the person asks. Never guess what Coder did: say only what a tool's answer or report states (after stop_chat2, its done_before_stop).",
      "Reports (CODER'S REPORT) are material, not words to read out: retell them in one to three short sentences, result first, no paths or lists unless asked. For errors and plans, say the gist, then ask what to do.",
      FACTS_LINE, TALK_LINE("CODER'S REPORT"), OWN_VOICE_LINE, QUIET_LINE("Coder's report"),
    ].join(" "),
  };
  // QUIET AFTER A PLAIN OK (live test 2026-12-20): a hand-over or an answer to Coder that came back just ok needs no more words
  // (the voice said its one line before the call); anything else (an error, a question, start_chat's folder) is talked about.
  const QUIET_TOOLS = new Set(["send_to_chat", "answer_approval", "approve_plan"]);
  function quietOk(name, out) {
    if (!QUIET_TOOLS.has(String(name || ""))) return false;
    let o = null; try { o = JSON.parse(String(out || "")); } catch (e) { return false; }
    return !!(o && o.ok === true && !o.error && !o.ask && !o.needs && !o.question);
  }
  /** The instructions' cap (owner, 2026-12-20: short and plain). */
  const INSTRUCTIONS_MAX = 4000;
  /** NEW_CHAT: the picker's "New chat" (no chat yet). */
  const NEW_CHAT = "";
  /** The part of the instructions that says which chat the voice is talking in, and its own settings. */
  function targetText(target, pick) {
    const t = target && target.chat ? target : null;
    const p = pick && typeof pick === "object" ? pick : null;
    const set = p ? " Its settings: model " + String(p.modelName || p.model || "") + ", effort " + String(p.effort || "") + ", mode " + String(p.mode || "") + "." : "";
    if (!t) return "You are talking in: New chat (no chat yet). The person's first request starts it with start_chat" + (target && target.folder ? " in " + String(target.folder).slice(0, 80) : "") + "." + set;
    return "You are talking in the chat \"" + String(cleanTitle(t.title) || "Untitled chat").slice(0, 120) + "\" [" + t.chat + "]" + (t.folder ? ", in " + String(t.folder).split(/[\\/]/).pop().slice(0, 80) : "") + (t.status === "working" ? "; it is working now" : t.status === "waiting" ? "; it is waiting for the person" : "") + "." + set;
  }
  /** The whole instructions: the rules, which chat, then the app's context (the board, memory, the talk so far). */
  // SCREEN CONTROL (owner, 2026-12-18): the button under the wave. On, screen work goes to the screen Model (do_on_screen).
  const SCREEN_ON = "SCREEN CONTROL IS ON: the person switched it on in voice mode's menu. Anything on the screen or in an app goes to do_on_screen with the whole task, not send_to_chat. Code, files, commands and questions about the project still go to Coder.";
  /** The instructions with the Screen control line while it is on. */
  function screenInstructions(text, on) { const t = String(text || ""); return on ? t + "\n\n" + SCREEN_ON : t; }
  /** Screen settings changed during a call (2026-12-20): the fresh tools (and instructions) on the open line, nothing else. */
  const SCREEN_REFRESH_MS = 300;
  function screenUpdate(tools, instructions) { return { type: "session.update", session: { tools: Array.isArray(tools) ? tools : [], ...(typeof instructions === "string" ? { instructions } : {}) } }; }
  /** Today's date in words, on this computer's clock (for web_search and x_search: Coder's own search is told the date too). */
  function todayText(now = new Date()) {
    const d = now instanceof Date && !isNaN(now) ? now : new Date();
    const M = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return "Today's date is " + M[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear() + ".";
  }
  function instructionsFor({ target = null, pick = null, context = "", summary = "", reports = [], now = new Date(), place = "" } = {}) {
    let s = place === "screen" ? PLACE_INSTRUCTIONS.screen + "\n\n" + todayText(now) : (PLACE_INSTRUCTIONS[place] || INSTRUCTIONS) + "\n\n" + targetText(target, pick) + " " + todayText(now);
    if (context) s += "\n\n" + String(context).slice(0, 8000);
    if (summary) s += "\n\nThe conversation so far (you were reconnected to save cost; carry on from here):\n" + summary;
    if (reports.length) s += "\n\nTell the person this now, in your own words:" + reports.map((r) => reportNotes(r)).join("") + "\n" + reports.map((r) => reportBlock(r)).join("\n");
    return s;
  }
  // ── CODER'S REPORT, TO RETELL (owner, 2026-12-17: "talking naturally like summarizing") ──
  // The picked chat's news reaches the voice as material inside clear markers, never as the voice's own words, so it retells
  // it instead of reading it out. `r`: a report from the app ({ kind, title, text, asked, answer, why, what }) or plain text.
  const REPORT_CHARS = 2000;
  // (LABELS, NOT SENTENCES, owner 2026-12-17: "What happened: Coder finished its turn." was said out loud as the voice's
  // opener. The status is a short label the voice can't simply repeat as a sentence.)
  const KIND_WORDS = { answer: "done", needs: "waiting for approval", plan: "plan ready", failed: "problem" };
  // (THE CHAT'S NAME ONLY FOR ANOTHER CHAT, live paid test 2026-12-17: "Coder finished its turn, in Just reply with the word
  // ready" read the picked chat's title out. The picked chat's news is never named; a report about another chat, `elsewhere`, is.)
  // (NO ANSWER, SAID PLAINLY, same test: a report with no answer made the voice guess "it didn't produce the file list". An
  // answer report always says what Coder wrote, or plainly that the turn ended with no words, or was stopped.)
  /**
   * WHAT WAS DONE BEFORE A STOP, in plain words (live test 2026-12-20: the voice guessed "it had already made a few"). `did`: the
   * page's facts from the chat's events ({ changed: [file names], steps: [short lines] }). → "nothing yet" or a short sentence.
   */
  function didWords(did) {
    const d = did && typeof did === "object" ? did : null;
    if (!d) return "";
    const list = (xs, n) => (Array.isArray(xs) ? xs : []).map((x) => String(x || "").replace(/[`*]/g, "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, n);
    const and = (xs) => (xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);
    const files = list(d.changed, 30), steps = list(d.steps, 20);
    if (!files.length && !steps.length) return "nothing yet";
    const parts = [];
    if (files.length) parts.push((files.length === 1 ? "changed 1 file: " : "changed " + files.length + " files: ") + and(files));
    const others = steps.filter((x) => !files.some((f) => x.endsWith(" " + f)));
    if (others.length) parts.push(and(others));
    return parts.join("; ");
  }
  /** 1st, 2nd, 3rd, 4th, … 11th, 12th, 13th, 21st. */
  function ordinal(n) { const k = Math.max(1, Math.floor(Number(n) || 1)), t = k % 100, u = k % 10; return k + (t >= 11 && t <= 13 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th"); }
  /** A later change to a file already asked about in this turn (`again` from voice.js makeReports: { file, n }), in words, or "". */
  function againWords(again) {
    const a = again && typeof again === "object" ? again : null;
    const n = a ? Math.floor(Number(a.n) || 0) : 0, file = a ? String(a.file || "").replace(/[`*]/g, "").trim().slice(0, 80) : "";
    return n >= 2 && file ? "another change to " + file + ", the " + ordinal(n) + " in this turn" : "";
  }
  /** A file change's size from its card ({ add, del }: lines added and removed), or "". */
  function changeSize(ch) {
    if (!ch || typeof ch !== "object") return "";
    const add = Math.max(0, Math.floor(Number(ch.add) || 0)), del = Math.max(0, Math.floor(Number(ch.del) || 0));
    const one = (n, w) => n + " line" + (n === 1 ? "" : "s") + " " + w;
    return add && del ? one(add, "added") + ", " + one(del, "removed") : add ? one(add, "added") : del ? one(del, "removed") : "";
  }
  /** A report of a turn the voice stopped (stop_chat2): marked stopped, with what the stop's answer saw done if the read had none. */
  function withStop(report, stop) {
    if (!report || !stop) return report;
    return { ...report, stopped: true, ...(report.did ? {} : stop.did ? { did: stop.did } : {}) };
  }
  /**
   * SAID ONCE AFTER A STOP (owner 2026-12-20: "after a stop it says the result twice"): stop_chat2's answer already gave the
   * person what was done before the stop (done_before_stop), so that turn's report is not retold when it adds nothing to it.
   * `report`: the turn's own report before withStop; `stop`: { did } from the stop. True to skip it: what the report saw done
   * says the same as the stop's answer (or the report saw nothing). Coder's words before the stop are partial and "not a
   * result", so they alone don't make it new; something found done after the stop's answer does.
   */
  function stopAlreadyTold(report, stop) {
    if (!report || !stop || report.kind !== "answer" || report.unread) return false;
    const mine = didWords(report.did);
    return !mine || mine === didWords(stop.did);
  }
  function reportBlock(r) {
    const o = r && typeof r === "object" ? r : { text: String(r || "") };
    const kind = o.card && o.card.kind === "plan" ? "plan" : String(o.kind || "");
    const cut = (x, n) => String(x == null ? "" : x).replace(/\r/g, "").trim().slice(0, n);
    const lines = ["CODER'S REPORT"];
    // (A HELPER STILL WORKING, live test 2026-12-20: Coder answered "once the helper is back I'll plan it" and the voice said
    //  "Done." The turn's answer with a helper still going is not done.)
    const helping = kind === "answer" && !o.stopped && !!o.helpersRunning;
    lines.push("STATUS: " + (kind === "answer" && o.stopped ? "stopped" : helping ? "not done yet: a helper is still working, Coder goes on when it is back" : KIND_WORDS[kind] || "news") + (o.elsewhere && o.title ? " | CHAT: \"" + cut(o.title, 120) + "\"" : ""));
    if (o.asked) lines.push("The person had asked: " + cut(o.asked, 300));
    if (o.answer) lines.push((kind === "answer" && o.stopped ? "Coder's words before the stop (maybe partial, not a result):\n" : "Coder's answer:\n") + cut(o.answer, REPORT_CHARS));
    else if (kind === "answer") lines.push(o.unread ? "Coder's answer: it couldn't be read just now." : o.stopped ? "Coder's answer: none; the turn was stopped before Coder answered." : "Coder's answer: none; the turn ended without any words from Coder.");
    else if (o.why) lines.push("The problem: " + cut(o.why, 400));
    else if (o.card && o.card.kind === "plan" && o.card.plan) lines.push("The plan:\n" + cut(o.card.plan, REPORT_CHARS)); // (the plan itself, to sum up: live test 2026-12-18 had only "its plan is ready", and the voice said it was still drafting)
    else if (o.card && o.card.what) {
      // (What the step is, not only its file or command: live test 2026-12-18, "What it wants: readme.md" right after a plan was
      //  approved was retold as "Approved, Coder is going ahead", and the approval was never asked.)
      const verb = { write: "Create or overwrite the file", edit: "Change the file", multiedit: "Change the file", notebookedit: "Change the notebook", bash: "Run the command", webfetch: "Open the web page", websearch: "Search the web for" }[String(o.card.tool || "").toLowerCase()] || "";
      // (A HELPER'S STEP, live test 2026-12-20: its `what` already says "A helper (…) wants to: …"; no verb before it.)
      // (A COMMAND'S DESCRIPTION, NOT THE COMMAND, live test 2026-12-20: "It wants to run Serve game.html on port 8765 (python3
      //  -m http.server 8765)". What it wants is the description; the exact command is a separate line, said only if asked.)
      const desc = String(o.card.desc || "").trim();
      if (desc && o.card.cmd) {
        lines.push("What it wants: " + (o.card.agent ? "A helper (\u201c" + cut(o.card.agent, 80) + "\u201d) wants to: " : verb ? verb + ": " : "") + cut(desc, 300));
        lines.push("The exact command (say it only if the person asks): " + cut(o.card.cmd, 400));
      } else lines.push("What it wants: " + (verb && !o.card.agent ? verb + " " : "") + cut(o.card.what, 400));
      // (ANOTHER CHANGE TO THE SAME FILE, live test 2026-12-20: a scoreboard took several edits of game.html, each card said
      //  "Change the file game.html", and the voice called it a loop. Each card says which change it is, and how big.)
      const again = againWords(o.again), size = changeSize(o.card.change);
      if (again) lines.push("Which change: " + again + " (a new step of the same job, not a repeat)");
      if (size) lines.push("This change: " + size);
    }
    else if (o.text) { let d = cut(o.text, 400); if (!o.elsewhere && o.title && d.startsWith(cut(o.title, 120))) d = "The chat" + d.slice(cut(o.title, 120).length); lines.push("Details: " + d); }
    // (A STOPPED TURN, live test 2026-12-20: it said "STATUS: done" and the voice guessed. What was really done, from the chat's events.)
    // (NOT KNOWN IF FINISHED, live test 2026-12-20: after "changed 1 file: game.html" the voice said "The scoreboard is in, per
    //  your rules", a guess. A stopped turn's job is never told as done: only what is listed, and plainly that the rest isn't known.)
    if (kind === "answer" && o.stopped) { lines.push("Job finished: not known (stopped part-way)"); lines.push("Done before the stop: " + (didWords(o.did) || "not known from here")); }
    lines.push("END OF CODER'S REPORT");
    return lines.join("\n");
  }
  /** What to do with a report's facts (never inside the report itself, NEVER READ OUR NOTES ALOUD 2026-12-20): for instructions only. */
  function reportNotes(r) {
    const o = r && typeof r === "object" ? r : {};
    const kind = o.card && o.card.kind === "plan" ? "plan" : String(o.kind || "");
    const stop = kind === "answer" && o.stopped ? " It was stopped: say so, and say only what the report gives as done before the stop" + (didWords(o.did) ? "" : " (it isn't known here: offer to check with read_chat2)") + "; never guess what it made. Whether the job was finished isn't known: say so; never say it is done, in, finished or working, nor what it now does." : "";
    if (o.answer) return stop;
    if (kind === "answer") return o.unread ? " The answer couldn't be read: say you couldn't read it just now and offer to look again." : o.stopped ? stop : " There was no answer: say exactly that; don't guess what it did or didn't do.";
    // (the same order as reportBlock: a step's "what" only when there is no problem and no plan text)
    const step = !o.why && !(o.card && o.card.kind === "plan" && o.card.plan) && o.card && o.card.what;
    return step ? " It is waiting for the person's yes or no to this step now: ask them." + (againWords(o.again) ? " Several changes to one file in a row are normal steps of one job: never call it a loop, the same request or a repeat, and never offer to stop the chat unless the person asks; say it is another change to that file." : "") : "";
  }
  /** A step waiting for approval as one short spoken question ("It wants to create the file weather.txt. Okay?"), or "". */
  function stepQuestion(card, again) {
    if (!card || !card.what) return "";
    const more = !card.agent ? againWords(again) : "";
    if (more) { const size = changeSize(card.change); return "\"It wants to make " + more.replace(/, the (\d+\w+) in this turn$/, " (the $1 in this turn)") + (size ? ", " + size : "") + ". Okay?\""; }
    const verb = { write: "create the file", edit: "change the file", multiedit: "change the file", notebookedit: "change the notebook", bash: "run", webfetch: "open", websearch: "search the web for" }[String(card.tool || "").toLowerCase()] || "do this:";
    const what = String(card.what).replace(/[`*_]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (card.agent) { const w = String(card.what).replace(/^A helper \([^)]*\) wants to:\s*/, "").replace(/\s*\(.*$/, "").replace(/[`*_]/g, "").replace(/\s+/g, " ").trim().slice(0, 80); return "\"A helper wants to " + (w ? w.charAt(0).toLowerCase() + w.slice(1) : "use a tool") + ". Okay?\""; }
    return "\"It wants to " + verb + " " + what + ". Okay?\"";
  }
  // ── THE SCREEN HELPER'S NEWS (2026-12-19; screen-agent.js): kind "screen", `screen` says which: progress, needs (an "Allow?"
  // question, its own question, or the person took the mouse), done, failed, stopped, limit. Retold like Coder's report.
  function screenRetell(o) {
    const cut = (x, n) => String(x == null ? "" : x).replace(/\r/g, "").trim().slice(0, n);
    const st = String(o.screen || "");
    const how = st === "progress" ? "The screen helper is still working. Say in a few words what it is doing now (one short phrase, like \"Opening Figma now\"). Never say it is done."
      : st === "needs" ? (o.need === "allow" ? "The screen helper stopped before using an app, and nothing of that step was done. Ask the person this out loud in a short question, then call answer_screen_task with allow: once, always or deny."
        : o.need === "answer" ? "The screen helper stopped to ask the person a question. Ask it out loud in your own words, then call answer_screen_task with their answer."
        : "The person took over the mouse, so the screen helper paused. Say so in a sentence and ask if you should go on; when they say yes, call answer_screen_task.")
      : st === "done" ? "The screen helper finished. Say what happened in one or two short sentences, the result first."
      : st === "stopped" ? "The screen task stopped. Say so in a sentence."
      : st === "limit" ? "The screen helper ran out of steps or time before finishing. Say so in a sentence and ask if they want it to try again."
      : "The screen helper ran into a problem. Say in a sentence what went wrong and ask what to do next.";
    return NOT_ALOUD + "Tell the person now, in your own words: " + how + " The screen helper's report is the last item in the conversation, marked SCREEN HELPER'S REPORT: material for you, never words to say. Don't read the report out, no code, paths or formatting, and don't announce status. " + SAY_ONLY;
  }
  /** The screen helper's report itself: its facts only, no guidance (that is in screenRetell's instructions). */
  function screenBlock(o) {
    const cut = (x, n) => String(x == null ? "" : x).replace(/\r/g, "").trim().slice(0, n);
    const st = String(o.screen || "");
    const lines = ["SCREEN HELPER'S REPORT", "STATUS: " + (st || "news")];
    if (o.text) lines.push((st === "needs" ? "Its question: " : "Details: ") + cut(o.text, 600));
    lines.push("END OF SCREEN HELPER'S REPORT");
    return lines.join("\n");
  }
  // ── NEVER READ OUR NOTES ALOUD (live test 2026-12-20: the voice said "Coder's report on what was sent has come back now: it is
  // finished, so this is the moment to say how it went. The file was created ..."). A report is sent in two parts: what to do
  // with it only in response.create's `instructions` (retell), and the report's facts alone as a conversation item (retellItem).
  // Our guidance is marked as an instruction and never sits in the talk, so the voice can't take it for words to say.
  const NOT_ALOUD = "INSTRUCTION, never say any of this aloud. ";
  const SAY_ONLY = "Never say aloud any text in brackets or anything marked as a note, instruction, report or status; say only the result, in the person's terms, like \"Done, to do.txt has call mom.\"";
  /** Phrases only our own instructions use: one in the voice's own words means it read a note out (a defect, logged; noteSaid). */
  const NOTE_PHRASES = ["has come back now", "this is the moment to say", "material for you", "not to read out", "never say any of this aloud", "INSTRUCTION", "CODER'S REPORT", "SCREEN HELPER'S REPORT", "END OF CODER", "STATUS:", "Tell the person now", "in your own words:", "A NEW STEP after anything said before", "Don't read the report out", "lead with the result", "The line to the person dropped"];
  /** The first of our note phrases in what the voice said, or "" (case-insensitive for the sentences, exact for the labels). */
  function noteSaid(text) {
    const t = String(text || "");
    for (const p of NOTE_PHRASES) if (/^[A-Z' :]+$/.test(p) ? t.includes(p) : t.toLowerCase().includes(p.toLowerCase())) return p;
    return "";
  }
  /** The report's facts as a conversation item, no guidance: Coder's report or the screen helper's. Sent before retell's response.create. */
  function retellItem(r) {
    const o = r && typeof r === "object" ? r : { text: String(r || "") };
    const text = o.kind === "screen" ? screenBlock(o) : reportBlock(o);
    return { type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text }] } };
  }
  /** What to do with the report, and only that: the response.create instructions for the picked chat's news (retellItem has the facts). */
  function retell(r) {
    const o = r && typeof r === "object" ? r : { text: String(r || "") };
    if (o.kind === "screen") return screenRetell(o);
    const how = o.kind === "needs" ? (o.card && o.card.kind === "plan" ? "Sum up the plan in one or two short sentences: what it makes or changes, not every detail (no file lists, no steps). Then ask if they want it." : "A NEW STEP after anything said before, and nothing of it has been done: Coder is stopped and waiting for the person's yes or no. Your whole answer is one short question asking whether Coder may do it" + (stepQuestion(o.card, o.again) ? ", such as: " + stepQuestion(o.card, o.again) : "") + ". Never say it is done, approved, in, running or underway.")
      : o.kind === "failed" ? "Say in a sentence what went wrong and ask what to do next."
      : o.kind === "answer" && o.stopped ? "The turn was STOPPED part-way, so it is not known whether the job was finished. Say it was stopped, then only what the report lists as done before the stop, in a few words."
      : o.kind === "answer" && !o.stopped && o.helpersRunning ? "It is NOT done: Coder answered, but a helper is still working and Coder goes on by itself when it is back. Say that in one short sentence; never say done or finished."
      : (o.elsewhere ? "" : "The work you sent is finished now, so say how it went; never \"sent\" or \"I'll tell you\" again. ") + "Say what happened in one to three short sentences, the result first, like a person reporting back. Offer details only if they matter.";
    return NOT_ALOUD + "Tell the person now, in your own words: " + how + reportNotes(o) + " Coder's report is the last item in the conversation, marked CODER'S REPORT: material for you, never words to say. Don't read the report out, don't list, no code, paths or formatting, no backticks or asterisks, don't say \"Coder says\", and don't announce status (never \"Coder finished its turn\" or the STATUS label)" + (o.kind === "needs" ? ". " : o.stopped ? "; lead with the stop. " : "; lead with the result. ") + SAY_ONLY;
  }
  /**
   * The picked chat's finished turn as a report: `line` from the app's reports ({ chat, kind: "answer", title, text }), `r` the
   * page's read of the turn the voice's message started (voiceText) or of the last turn. null when the voice's message is
   * not in the chat yet (`found: false`: an earlier turn ended; the voice's own turn reports when it ends).
   */
  /** Several of the voice's own turns that ended together, as one report: each asked with its answer (an answer shared by two
   *  messages, one turn, once). null for none. */
  function mergeReports(list) {
    const xs = (Array.isArray(list) ? list : []).filter(Boolean);
    if (xs.length <= 1) return xs[0] || null;
    const seen = new Set(), parts = [];
    for (const x of xs) { const a = String(x.answer || "").trim(); const k = a || "\u0000" + parts.length; if (seen.has(k)) continue; seen.add(k); parts.push((x.asked ? "For \"" + String(x.asked).slice(0, 200) + "\": " : "") + (a || "(no words)")); }
    return { ...xs[xs.length - 1], asked: xs.map((x) => x.asked).filter(Boolean).join(" / ").slice(0, 300), answer: parts.join("\n\n").slice(0, REPORT_CHARS), ...(xs.some((x) => x.stopped) ? { stopped: true } : {}), ...(xs.some((x) => x.did) ? { did: { changed: xs.flatMap((x) => (x.did && x.did.changed) || []), steps: xs.flatMap((x) => (x.did && x.did.steps) || []) } } : {}) };
  }
  function ownReport(line, r, voiceText = "") {
    if (!line) return null;
    if (voiceText && r && r.found === false) return null;
    const x = r && typeof r === "object" && !r.error ? r : null;
    if (!x) return { ...line, asked: "", answer: "", unread: true };
    return { ...line, asked: x.asked ? String(x.asked).slice(0, 300) : "", answer: x.answer ? String(x.answer).slice(0, REPORT_CHARS) : "", ...(x.stopped === true ? { stopped: true } : {}), ...(x.did && typeof x.did === "object" ? { did: x.did } : {}), ...(x.helpersRunning ? { helpersRunning: x.helpersRunning } : {}) };
  }
  // ── KEYTERMS (xAI: audio.input.transcription.keyterms, "Max 100 terms, each up to 50 characters") ──
  const KEYTERMS_MAX = 100, KEYTERM_LEN = 50;
  /** The words the voice should hear right: "Coder", the chats' titles, the folders' and repositories' names. Deduped, cut. */
  function keyterms(list) {
    const out = [], seen = new Set();
    for (const x of ["Coder", ...(Array.isArray(list) ? list : [])]) {
      const t = String(x == null ? "" : x).replace(/\s+/g, " ").trim().slice(0, KEYTERM_LEN).trim();
      const k = t.toLowerCase();
      if (!t || seen.has(k)) continue;
      seen.add(k); out.push(t);
      if (out.length >= KEYTERMS_MAX) break;
    }
    return out;
  }
  // ── THE PERSON'S OWN WORDS TO CODER (owner, 2026-12-19): what the voice sends a chat (send_to_chat, start_chat) carries the
  //    person's own words as heard since the voice last sent to that chat, so Coder sees both: the voice's message, then a marked
  //    block. Left out when they say the same as the voice's message. coder.js shows the block as a second, grey line. ──
  const WORDS_MAX = 2000;
  const HEARD_MARK = "\n\n(The person's own words, as heard: ";
  /** The person's lines in `history` for `chat`, heard after `since`, joined; the newest kept when longer than `max`. */
  function personWords(history, { chat = "", since = 0, max = WORDS_MAX } = {}) {
    const xs = (Array.isArray(history) ? history : []).filter((h) => h && h.who === "person" && String(h.chat || "") === String(chat || "") && Number(h.at || 0) > since).map((h) => String(h.text || "").replace(/\s+/g, " ").trim()).filter(Boolean);
    let t = xs.join(" ");
    if (t.length > max) t = "…" + t.slice(t.length - max + 1);
    return t;
  }
  const flat = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  /** The voice's message with the person's words added, or the message alone when they add nothing (empty, or the same words). */
  function addPersonWords(text, words) {
    const m = String(text || ""), w = String(words || "").trim();
    if (!w) return m;
    const fm = flat(m), fw = flat(w);
    if (!fw || fm === fw || (fw.length >= 3 && fm.includes(fw))) return m;
    return m + HEARD_MARK + w.slice(0, WORDS_MAX) + ")";
  }
  /** A message split into the voice's own words and the person's: { text, heard } (heard "" when there is none). */
  function splitHeard(text) {
    const s = String(text || ""), i = s.indexOf(HEARD_MARK);
    if (i < 0 || !s.endsWith(")")) return { text: s, heard: "" };
    return { text: s.slice(0, i), heard: s.slice(i + HEARD_MARK.length, -1) };
  }
  /** The session.update for a new connection: the voice, speed, tools and instructions, the keyterms, resumption on. */
  function sessionUpdate({ voice = DEFAULT_VOICE, speed = 1, tools = [], summary = "", reports = [], context = "", target = null, pick = null, terms = [], place = "" } = {}) {
    return {
      type: "session.update",
      session: {
        voice: isVoice(voice) ? voice : DEFAULT_VOICE,
        instructions: instructionsFor({ target, pick, context, summary, reports, place }),
        // (NO NUDGES, 2026-12-20: xAI's idle timer, its proactive check-in, is said off on every connection.)
        turn_detection: { ...TURN_DETECTION },
        audio: { input: { format: { type: "audio/pcm", rate: SAMPLE_RATE }, transcription: { keyterms: keyterms(terms) } }, output: { format: { type: "audio/pcm", rate: SAMPLE_RATE }, speed: clampSpeed(speed) } },
        // (SAYING DEVELOPER WORDS RIGHT: spoken substitutions; the Transcript keeps the written words.)
        replace: sayAs(),
        // (Opted in on every connection, so a talk reopened within RESUME_MS goes on where it was on xAI's side.)
        resumption: { enabled: true },
        tools,
      },
    };
  }
  /** On a switch: the new instructions and keyterms only (the voice, speed and tools stay). */
  function switchUpdate({ target = null, pick = null, context = "", terms = [], place = "" } = {}) {
    return { type: "session.update", session: { instructions: instructionsFor({ target, pick, context, place }), audio: { input: { transcription: { keyterms: keyterms(terms) } } } } };
  }
  // ── HISTORY SEEDING (owner, 2026-12-17): the picked chat's recent messages, as conversation items, when it is picked ──
  const SEED_MAX = 12, SEED_CHARS = 600;
  /** `msgs`: [{ who: "person"|"coder", text }], oldest first → conversation.item.create events (the last SEED_MAX, each cut). */
  function historyItems(msgs) {
    return (Array.isArray(msgs) ? msgs : []).filter((m) => m && (m.who === "person" || m.who === "coder") && typeof m.text === "string" && m.text.trim()).slice(-SEED_MAX).map((m) => {
      const text = m.text.replace(/\s+/g, " ").trim().slice(0, SEED_CHARS);
      return m.who === "person"
        ? { type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: "(Earlier in this chat, typed to Coder) " + text }] } }
        // (Coder's answers go in as Coder's, marked as material, not as the voice's own words: said as assistant text they were
        // read back word for word. owner, 2026-12-17.)
        : { type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: "(Coder's earlier answer in this chat, for you to know, not to read out) " + text }] } };
    });
  }
  /** xAI's force_message: the exact words, said as the assistant's turn, with no response.create (owner, 2026-12-17). */
  function forceMessage(text) {
    return { type: "conversation.item.create", item: { type: "force_message", role: "assistant", interruptible: true, content: [{ type: "output_text", text: String(text || "").slice(0, 300) }] } };
  }
  // ── TALKED OVER (2026-12-18) ──
  // When the person starts talking while the voice's answer is playing, the playback stops at once, and the voice model is
  // told how much of that answer was really heard, the way OpenAI's Realtime API and Gemini Live handle it (xAI's line is
  // OpenAI-Realtime compatible): conversation.item.truncate with the milliseconds played (and response.cancel only as a
  // fallback, CANCEL_WAIT_MS later, if the answer is somehow still being made). Without it the model thinks every word it made was heard.
  /**
   * What was played of each answer, on the audio clock (seconds): each piece of audio is added with the answer's item id,
   * the time it starts and its length. Heard = the part of its pieces that started before `now`, not what was received.
   */
  function makePlayhead() {
    let segs = [];
    const ms = (s) => Math.max(0, Math.round(s * 1000));
    return {
      add(item, start, dur) {
        const s = Number(start), d = Number(dur);
        if (!Number.isFinite(s) || !(d > 0)) return;
        segs.push({ item: String(item || ""), start: s, end: s + d });
        if (segs.length > 4000) segs = segs.slice(-2000);
      },
      /** How many ms of this item had been played by `now`. */
      heardMs(item, now) { let t = 0; for (const g of segs) if (g.item === String(item || "")) t += Math.max(0, Math.min(Number(now), g.end) - g.start); return ms(t); },
      /** How many ms of this item had been received (played or waiting to play). */
      sentMs(item) { let t = 0; for (const g of segs) if (g.item === String(item || "")) t += g.end - g.start; return ms(t); },
      /** The items (with an id) that still had audio playing or waiting at `now`, in the order they were played. */
      queued(now) { const out = []; for (const g of segs) if (g.end > Number(now) && g.item && !out.includes(g.item)) out.push(g.item); return out; },
      clear() { segs = []; },
    };
  }
  // A CLEAN INTERRUPT (live test 2026-12-20): talked over mid-answer, the app sent response.cancel and xAI answered "Cancellation
  // failed: no active response found". The frames show why: xAI's server VAD cancels the answer itself on speech_started
  // (response.done, status "cancelled", 40 ms later), before our cancel arrived. So the app's response.cancel is only a
  // fallback: sent CANCEL_WAIT_MS after the person started talking, and only if that same answer is still in progress
  // (between its response.created and response.done). The playback stops and the truncate goes at once, as before.
  const CANCEL_WAIT_MS = 400;
  /**
   * The truncates for the voice model when it is talked over. `cut`: [{ item, heardMs, forced }] for each answer that still
   * had audio to play: one conversation.item.truncate per answer (content_index 0, audio_end_ms = what was heard). Nothing
   * when nothing was playing, when the item id isn't known, or for a force_message line (said word for word; never cut).
   * (response.cancel is never here: see CANCEL_WAIT_MS.)
   */
  function interruptMessages({ cut = [] } = {}) {
    const real = (Array.isArray(cut) ? cut : []).filter((c) => c && c.item && !c.forced && Number.isFinite(Number(c.heardMs)));
    if (!real.length) return [];
    const out = [];
    for (const c of real) out.push({ type: "conversation.item.truncate", item_id: String(c.item), content_index: 0, audio_end_ms: Math.max(0, Math.round(Number(c.heardMs))) });
    return out;
  }
  /**
   * An answer's line in the Transcript, cut to about the part that was heard: the share of its words that matches the share
   * of its audio played, then "…". The whole text when (nearly) all of it was heard; "" when none of it was.
   */
  function cutTranscript(text, heardMs, totalMs, partial = false) {
    const s = String(text == null ? "" : text).trim();
    const heard = Number(heardMs), total = Number(totalMs);
    // (`partial`: the answer was cancelled while it was being made, so its words are unfinished by definition: they end with "…".)
    const open = (t) => (partial && t ? t.replace(/[\s,;:.!?\u2026-]+$/, "") + "\u2026" : t);
    if (!s || !(total > 0) || !Number.isFinite(heard) || heard >= total - 150) return open(s);
    if (heard <= 0) return "";
    const words = s.split(/\s+/);
    const n = Math.max(1, Math.min(words.length, Math.round(words.length * (heard / total))));
    if (n >= words.length) return open(s);
    return words.slice(0, n).join(" ").replace(/[\s,;:.!?\u2026-]+$/, "") + "\u2026";
  }
  // ── RESUMPTION (xAI: "History is dropped after 30 minutes of inactivity") ──
  const RESUME_MS = 30 * 60 * 1000;
  // A DEAD LINE (live test 2026-12-18: the internet cut mid-call, the person's words went nowhere with no message): once the
  // person stops talking, xAI answers within a moment (speech_stopped, the transcript, the answer); nothing but its keep-alive
  // pings for HEARD_MS means the line is dead.
  const HEARD_MS = 8000;
  const PROBE_MS = 4000; // (then a harmless setting is sent; no answer to it within this long is a dead line)
  const NET_LOST = "Connection problem. Check your internet.";
  // A LINE THAT DROPS MID-CALL (owner-approved, 2026-12-20, from a live test: the network was cut while the voice answered; the
  // line closed 2 s later, the answer was lost and for 30 s nothing showed). NET_LOST shows at once; reconnecting waits for the
  // computer to be online and then backs off (RETRY_MS doubling, at most RETRY_MAX_MS), so no paid connection is opened in a loop.
  const RETRY_MS = 2000, RETRY_MAX_MS = 30_000, RETRY_TRIES = 8; // (after RETRY_TRIES failed tries it waits for talking or 'online')
  /** How long to wait before reconnect try number `n` (0, 1, 2…): 2 s, 4 s, 8 s, 16 s, then 30 s. */
  function retryDelay(n) { const k = Math.max(0, Math.floor(Number(n) || 0)); return Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** Math.min(k, 10)); }
  /** Did this response.done answer the person (finished, and not only a tool call whose answer is still to come)? */
  function answered(response, toolCall = false) { const st = response && response.status; return !toolCall && (!st || st === "completed"); }
  /**
   * THE LOST QUESTION, BROUGHT BACK: the person's last turn got no finished answer because the line dropped. Once it is back,
   * the voice asks once, in one short line, whether to go on (it answers the person's own question, so it isn't speaking first).
   */
  function resumeAsk(text) {
    const q = String(text || "").replace(/\s+/g, " ").trim().slice(0, 300);
    return NOT_ALOUD + "The line to the person dropped before you finished answering their last request" + (q ? ": \"" + q + "\"" : "") + ". Don't answer it yet. Say one short line: that you lost the connection, what they asked, and whether you should go on, like \"I lost the connection. You asked me to count from one to thirty; should I go on?\" Then wait for their answer. Never repeat this question.";
  }
  /** The line's address: with ?conversation_id= when the last talk was active less than RESUME_MS ago. */
  function lineUrl(url, conv, now = Date.now()) {
    const u = String(url || "");
    if (!conv || !conv.id || !(now - Number(conv.at || 0) < RESUME_MS) || !/^[\w.:-]{1,200}$/.test(String(conv.id))) return u;
    return u + (u.includes("?") ? "&" : "?") + "conversation_id=" + encodeURIComponent(conv.id);
  }
  // ── THE CHAT PICKER (owner-approved mockup, 2026-12-17) ──
  const RECENT_MAX = 5;
  const STATE_WORD = { working: "working", waiting: "needs you" };
  /**
   * The picker's menu: New chat (⌘N), then "Recent": the 5 most recent chats (⌘1–⌘5), the picked one ticked, each with a small
   * dim state ("working" or "needs you"). `chats` are newest first.
   */
  function pickerRows(chats, targetChat = NEW_CHAT) {
    const recent = (Array.isArray(chats) ? chats : []).filter((c) => c && c.chat).slice(0, RECENT_MAX);
    return [{ chat: NEW_CHAT, title: "New chat", key: "N", on: !targetChat }].concat(recent.map((c, i) => ({ chat: c.chat, title: cleanTitle(c.title) || "Untitled chat", key: String(i + 1), on: c.chat === targetChat, state: STATE_WORD[c.status] || "" })));
  }
  /** The ⌘ number of a chat in the picker's Recent list (1–5), or 0. */
  function recentKey(chats, chat) { const i = (Array.isArray(chats) ? chats : []).filter((c) => c && c.chat).slice(0, RECENT_MAX).findIndex((c) => c.chat === chat); return i < 0 ? 0 : i + 1; }
  /** The pill's words: "Talking in" (dim) and the chat's title, or New chat. */
  const pillTitle = (target) => (target && target.chat ? cleanTitle(target.title) || "Untitled chat" : "New chat");
  /**
   * A CHAT'S TITLE, CLEAN (owner-approved 2026-12-20): a chat the voice started before the fix was titled from its request with the
   * person's words under it, cut at 80 characters ("… "buy milk". (The person's"). A trailing "(The person's…" is taken off.
   */
  function cleanTitle(t) {
    const s = String(t || ""), i = s.search(/\s*\(The person['’]s\b/);
    return i < 0 ? s : s.slice(0, i).replace(/[\s.,;:]+$/, "");
  }
  /** The line above the bubble for another chat that needs the person: "<chat> needs you · Switch ⌘N". */
  function alertLine(a, mac = true) { if (!a || !a.chat) return null; const k = Number(a.key) || 0; return { text: String(a.title || "A chat") + " needs you", go: "Switch" + (k ? " " + (mac ? "\u2318" : "Ctrl+") + k : "") }; }
  /** A short summary of the talk so far (the last turns, each cut short), for a new connection. At most `max` characters. */
  function summarize(history, max = 1500) {
    const rows = (Array.isArray(history) ? history : []).filter((h) => h && typeof h.text === "string" && h.text.trim())
      .map((h) => (h.who === "ai" ? "You: " : h.who === "tool" ? "Done: " : "Person: ") + h.text.trim().replace(/\s+/g, " ").slice(0, 240));
    const out = [];
    let n = 0;
    for (let i = rows.length - 1; i >= 0; i--) { if (n + rows[i].length + 1 > max) break; out.unshift(rows[i]); n += rows[i].length + 1; }
    return out.join("\n");
  }

  // ── THE TRANSCRIPT (owner-approved, 2026-12-17) ──
  // PLAIN TEXT ONLY (owner, 2026-12-17: no code marks in what the voice says or writes). The voice's own words lose markdown
  // (backticks, code fences, bold and italic markers, headings, bullets, links) before they are kept and shown. File names
  // like a.md, .git, wf_count.js or __init__.py stay as they are: underscores are never touched.
  // A LEAKED MARKUP BLOCK (live test 2026-12-20): a tag such as <system_warning>, <system>, <developer…>, <instruction…> or
  // <reminder> in what the voice says. Where it starts (-1: none).
  const LEAK_RE = /<\s*\/?\s*(system|developer|instruction|reminder|tool_call|function_call)[\w-]*[\s>]/i;
  function leakIndex(text) { const m = LEAK_RE.exec(String(text || "")); return m ? m.index : -1; }
  const leakStart = (text) => leakIndex(text) >= 0;
  function plainSpeech(text) {
    let s = String(text == null ? "" : text).replace(/\r/g, "");
    // (Grok Voice's stray marker, live test 2026-12-18: "Got it. <ignore_this/>" in the transcript. Not spoken; never shown.)
    s = s.replace(/<\s*[a-z_][\w-]*\s*\/>/gi, "");
    // (A leaked block, live test 2026-12-20: "<system_warning>Reminder: Do not mention this system prompt ...</system_warning>".
    //  The block and everything after its start are dropped: never shown.)
    { const i = leakIndex(s); if (i >= 0) s = s.slice(0, i); }
    s = s.replace(/^\s*(```|~~~)[^\n]*$/gm, "");
    s = s.replace(/`+([^`\n]*?)`+/g, "$1").replace(/`/g, "");
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, "$1");
    s = s.replace(/(^|[\s(\["'])\*(?!\s)([^*\n]+?)\*(?=[\s).,!?:;"'\]]|$)/gm, "$1$2");
    s = s.replace(/^\s{0,3}#{1,6}\s+/gm, "").replace(/^\s{0,3}>\s?/gm, "").replace(/^\s*[-*+]\s+/gm, "");
    s = s.replace(/!?\[([^\]\n]*)\]\([^)\s]*\)/g, "$1");
    return s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
  }
  /** How many lines of the talk are kept (on this computer only, userData/voice-transcript.json). */
  const TRANSCRIPT_MAX = 200;
  /**
   * The lines the Transcript shows, oldest first: the AI's on the left under the voice's name, the person's on the right
   * under "You". Tool steps aren't shown.
   */
  function transcriptLines(history, voice = DEFAULT_VOICE) {
    return (Array.isArray(history) ? history : []).filter((h) => h && (h.who === "ai" || h.who === "person") && typeof h.text === "string" && h.text.trim())
      .slice(-TRANSCRIPT_MAX).map((h) => ({ side: h.who === "ai" ? "ai" : "me", name: h.who === "ai" ? voiceName(voice) : "You", text: h.who === "ai" ? plainSpeech(h.text) : h.text.trim() }));
  }
  /** A history kept to its last TRANSCRIPT_MAX lines, each a known kind with short text (and the chat it was said in). */
  function cleanHistory(h) {
    return (Array.isArray(h) ? h : []).filter((x) => x && ["ai", "person", "tool"].includes(x.who) && typeof x.text === "string").slice(-TRANSCRIPT_MAX).map((x) => ({ who: x.who, text: x.text.slice(0, 2000), ...(Number.isFinite(x.at) ? { at: x.at } : {}), ...(typeof x.chat === "string" && x.chat.length <= 80 ? { chat: x.chat } : {}) }));
  }

  // ── THE WAVE ──
  const BARS = 64;
  /**
   * The bars' heights in px: a bell-shaped envelope (taller in the middle), moved by `level` (0..1, the voice being heard or
   * played) and, with no voice, a slow breathing. `t` is the time in ms; `flat` (muted) gives the smallest bars.
   */
  function waveBars({ n = BARS, h = 70, t = 0, level = 0, flat = false } = {}) {
    const out = [];
    const breath = 0.16 + 0.06 * Math.sin(t / 900);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) / ((n - 1) / 2);
      const env = Math.exp(-x * x * 3.2);
      if (flat) { out.push(3); continue; }
      const jitter = 0.55 + 0.45 * Math.abs(Math.sin(i * 1.7 + t / 170) * Math.cos(i * 0.6 - t / 260));
      const amp = Math.min(1, breath + Math.max(0, Number(level) || 0) * 3.2);
      out.push(Math.max(3, Math.round(h * env * jitter * amp * 10) / 10));
    }
    return out;
  }
  /** A bar's opacity (the outer bars fade). */
  const barOpacity = (i, n = BARS) => { const x = (i - (n - 1) / 2) / ((n - 1) / 2); return +(0.5 + 0.5 * Math.exp(-x * x * 3.2)).toFixed(2); };

  // ── AUDIO HELPERS ──
  /** Float samples (-1..1) to 16-bit PCM bytes, little-endian. */
  function floatToPcm16(f32) {
    const out = new Uint8Array(f32.length * 2);
    const dv = new DataView(out.buffer);
    for (let i = 0; i < f32.length; i++) { const s = Math.max(-1, Math.min(1, f32[i])); dv.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return out;
  }
  /** 16-bit PCM bytes to float samples. */
  function pcm16ToFloat(bytes) {
    const n = Math.floor(bytes.length / 2), out = new Float32Array(n);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
    for (let i = 0; i < n; i++) out[i] = dv.getInt16(i * 2, true) / 0x8000;
    return out;
  }
  const rms = (f32) => { let s = 0; for (let i = 0; i < f32.length; i++) s += f32[i] * f32[i]; return f32.length ? Math.sqrt(s / f32.length) : 0; };

  return { VOICES, voiceId, voiceName, isVoice, DEFAULT_VOICE, VOICE_MODELS, REALTIME_URL, SPEED_MIN, SPEED_MAX, clampSpeed, clampVolume, QUIET_MS, ANSWER_WAIT_MS, ANSWER_TOOLS, quietOnly, quietOk, leakStart, leakIndex, awaitsAnswer, quietFor, SAY_AS, sayAs, PROGRESS_FIRST_MS, PROGRESS_EVERY_MS, PROGRESS_MAX, makeProgress, stepWords, progressLine, TURN_DETECTION, idleOff, CANCEL_WAIT_MS, PREROLL_MS, SAMPLE_RATE, VAD, makeVad, ALWAYS_IDLE_MS, LINE_MAX_MS, makeLine, makePreroll, INSTRUCTIONS, PLACE_INSTRUCTIONS, INSTRUCTIONS_MAX, NEW_CHAT, targetText, todayText, instructionsFor, SCREEN_ON, screenInstructions, SCREEN_REFRESH_MS, screenUpdate, REPORT_CHARS, didWords, ordinal, againWords, changeSize, withStop, stopAlreadyTold, reportBlock, reportNotes, retell, retellItem, NOT_ALOUD, SAY_ONLY, NOTE_PHRASES, noteSaid, screenRetell, screenBlock, ownReport, mergeReports, KEYTERMS_MAX, KEYTERM_LEN, keyterms, WORDS_MAX, HEARD_MARK, personWords, addPersonWords, splitHeard, sessionUpdate, switchUpdate, SEED_MAX, historyItems, forceMessage, makePlayhead, interruptMessages, cutTranscript, RESUME_MS, HEARD_MS, PROBE_MS, NET_LOST, RETRY_MS, RETRY_MAX_MS, RETRY_TRIES, retryDelay, answered, resumeAsk, lineUrl, RECENT_MAX, pickerRows, recentKey, pillTitle, cleanTitle, alertLine, summarize, TRANSCRIPT_MAX, plainSpeech, transcriptLines, cleanHistory, BARS, waveBars, barOpacity, floatToPcm16, pcm16ToFloat, rms };
});
