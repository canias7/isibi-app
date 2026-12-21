// COMPUTER CONTROL, THE STEPS (owner, 2026-12-17; computer.js has the rules). One place both callers come through:
//   - a local chat's agent, through its runner's IPC channel (local.js "computer" → main.js → act(chat, …));
//   - the voice command center (voice-tools.js → main.js → act("voice", …)).
// Each step: the setting allows it, it is this caller's turn on the computer (one at a time), the person has not taken over or
// stopped it, the app it touches may be used (or the person is asked), a step that sends or deletes waits a few seconds with a
// Stop, then the system helper does it (computer-native.js) and the screen feed's newest frame comes back to check it, when the
// screen changed (computer-feed.js: the screen is seen through the feed only, never a screenshot tool; owner, 2026-12-17).
// Everything outside is given: the setting, the helper, the feed's probe and frames, the overlay, the clock. No Electron here.
"use strict";

const C = require("./computer");
const F = require("./computer-feed");

/** A short pause after a step, so the screen has changed before the check's frame. */
const SETTLE_MS = 350;
const TYPE_MAX = 4000;
const NO_COVERS = "The list of windows on the screen couldn't be read, so blocked apps couldn't be covered and no picture was taken. Try again in a moment.";
const HALT_TEXT = "The person stopped computer control. Nothing is done on the computer until they say to go on (a new message in a chat, Resume on the tag, or to the voice). End your turn and ask them.";

/** A number, or NaN. */
const num = (v) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);

/**
 * `settings()` → { mode, apps, blocked }. `native`: computer-native.js's helper. `capture({ mask, grid })` → a frame { data, type,
 * width, height, bounds } (bounds: the screen's, in points). `probe()` → the feed's tiny picture (computer-feed.js); without one
 * every look counts as a change. `overlay`: show/hide/countdown/draw (computer-overlay.html). `isSelf(app)`: whether an app is
 * Go Farther itself. `selfRects()`: Go Farther's windows (covered in every frame).
 */
function makeComputer({ settings, native, capture, probe = null, feedOpts = {}, overlay = null, isSelf = () => false, selfRects = () => [], now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), platform = process.platform, idleMs, waitMs, riskyMs = C.RISKY_PAUSE_MS, settleMs = SETTLE_MS }) {
  const grants = new Map(); // who → makeGrants()
  // (THE APP TO BRING BACK when Go Farther is in front, 2026-12-19: only the app that was really in front after a step that
  //  acted and was allowed, with its pid, never a name a step was given. Cleared when the turn ends.)
  const lastApp = new Map(); // who → { name, pid, bundle, process }
  const asked = new Map(); // who → Map(app's key → the step that asked about it), for grant()
  const askedOf = (who) => { if (!asked.has(who)) asked.set(who, new Map()); return asked.get(who); };
  const askKey = (app) => C.cleanApp(app).toLowerCase();
  /** A step's "Allow?" answer: remembered with the step that asked, so a terminal's answer covers a typed text only when the
   *  question was about that typed text. */
  const askOf = (who, name, d) => { askedOf(who).set(askKey(d.app), name); return { ok: false, ask: { app: d.app, question: d.why, step: name, ...(d.shell ? { shell: true } : {}) }, text: "Not done yet: " + d.why }; };
  // (AFTER A STOP the computer stays stopped for everyone, 2026-12-19: Stop handed it straight to the next chat in line. It is
  //  stopped until the person says to go on: a new message in a chat, Resume on the tag, or to the voice.)
  let halted = null; // { at } after a stop
  const stoppedAt = new Map(); // who → when it was stopped
  const elements = new Map(); // who → [{ id, name, role, x, y, width, height }] in screen points
  const shots = new Map(); // who → { width, height, bounds } of the last frame it got
  // (A STEP NOT SEEN, 2026-12-20, found by the screen Model on GitHub's real Mac: a digit in Calculator's display moved the feed's
  //  tiny probe too little to count (mean 0.04, no byte by 24), so the click came back "hasn't changed", the look after it too,
  //  and the model clicked on blind, into the Dock and Finder. A caller whose last step acted and came back without a picture
  //  gets one on its next look, so it can check the step; a look after a look still gets one only when the screen changed.)
  const unseen = new Set(); // who: its last acting step came back without a picture
  // (Per caller, audit 2026-12-18: one chat's pause or stop is never another's, and a stop is not lost when another caller is
  //  stopped later. Each is cleared by that caller's own endTurn / forget / resume.)
  const paused = new Map(); // who → { who, at } after the person clicked while it held the computer
  const stopped = new Set(); // who was stopped (Esc twice, the voice key, the tag's Stop), until its turn ends
  let lastStopped = null;
  // (The app's own key presses, 2026-12-18: the watcher sees them like the person's, so two Escapes pressed by a step stopped
  // computer control itself; GitHub's real Mac showed it. Only as many Escapes as the step itself presses are not counted,
  // during it and a moment after (audit 2026-12-18: the whole step was deaf before, so the person's Esc twice while a long
  // text was pasted did nothing).)
  let ownKeysUntil = 0, ownEsc = 0;
  const OWN_KEYS_GRACE_MS = 400;
  // (Who held the computer at the last change: a caller that loses it, by going idle or letting it go, loses its pause too.)
  let lastHolder = null;
  const takeover = C.makeTakeover();
  const esc = C.makeEscTwice();
  // (A caller that lets go itself after a step, letGo, keeps its pause: it is still paused at its next step.)
  let keepPause = false;
  const show = () => {
    const h = line.holder();
    if (lastHolder !== null && (!h || h.who !== lastHolder) && !keepPause) paused.delete(lastHolder);
    // (A new holder starts with the mouse watched afresh.)
    if ((h ? h.who : null) !== lastHolder) takeover.reset();
    lastHolder = h ? h.who : null;
    if (feed) feed.hold(!!h);
    if (!overlay) return;
    if (!h) { overlay.hide(); return; }
    overlay.show({ label: h.label || (h.who === "voice" ? "Voice mode" : "A chat"), waiting: line.waiting().map((w) => w.label || "another chat"), paused: paused.has(h.who) });
  };
  let n = 0;
  /** The frame's covers: Go Farther's own windows and the blocked apps' windows. */
  async function maskNow() {
    const s = C.cleanSettings(settings());
    let wins = [];
    // (COVERS FAIL CLOSED, 2026-12-19: when the window list can't be had, a blocked app's window can't be found to cover it, so
    //  no frame goes out at all.)
    try { wins = await native.windows(); } catch { wins = null; }
    if (!Array.isArray(wins)) { if (s.blocked.length) throw new Error(NO_COVERS); wins = []; }
    // (Go Farther's own windows are the ones selfRects names: not every window of its own the system lists. On Windows that list
    // has the overlay, a click-through window over the whole screen, so every frame came back all grey: GitHub's real Windows,
    // 2026-12-18. The overlay and the voice's dark layer are kept out of frames by content protection instead.)
    return [...selfRects(), ...wins.filter((w) => w && !isSelf(w) && s.blocked.some((b) => C.appMatches(b, C.namesOf(w)))).map((w) => ({ x: w.x, y: w.y, width: w.width, height: w.height }))];
  }
  // THE SCREEN FEED (computer-feed.js): watched while someone holds the computer; frames handed on when the screen changed.
  const feed = F.makeFeed({ probe: probe || (async () => Uint8Array.of(++n % 2 ? 0 : 255)), frame: async ({ grid }) => capture({ mask: await maskNow(), grid: grid === true }), ...feedOpts });
  const line = C.makeLine({ now, ...(idleMs ? { idleMs } : {}), ...(waitMs ? { waitMs } : {}), onChange: show });
  const grantsOf = (who) => { if (!grants.has(who)) grants.set(who, C.makeGrants()); return grants.get(who); };
  const WAIT_MAX_S = 30;
  const fail = (text) => ({ ok: false, error: text, text: "error: " + text });
  const SELF_TEXT = "That is Go Farther's own window: computer control never uses it.";

  /** The screen point a step aims at: x, y in the last view's pixels, or an element from the last list. */
  function target(who, a) {
    const shot = shots.get(who);
    if (a.element !== undefined && a.element !== null && a.element !== "") {
      const list = elements.get(who) || [];
      const n = num(a.element);
      const el = Number.isInteger(n) ? list.find((e) => e.id === n) : list.find((e) => String(e.name || "").toLowerCase() === String(a.element).toLowerCase()) || list.find((e) => String(e.name || "").toLowerCase().includes(String(a.element).toLowerCase()));
      if (!el) return { error: list.length ? "No element \"" + String(a.element).slice(0, 60) + "\" in the last list_elements. Call list_elements again." : "Call list_elements first, or give x and y from the view." };
      const c = { x: Math.round(el.x + el.width / 2), y: Math.round(el.y + el.height / 2) };
      // (An element whose middle is off the screen, 2026-12-18: not clicked at the screen's edge instead.)
      if (shot && !C.toShot(c.x, c.y, shot, shot.bounds)) return { error: "Element " + String(a.element).slice(0, 60) + " is off the screen now. Scroll it into view, then call list_elements again." };
      return { ...c, element: el };
    }
    const q = point(shot, a.x, a.y);
    // (A place inside a button from the last list_elements is a click on that button, 2026-12-19: a Send clicked by its place
    //  gets the countdown as one clicked by its name. The smallest one there.)
    if (!q.error) {
      const under = (elements.get(who) || []).filter((e) => q.x >= e.x && q.y >= e.y && q.x < e.x + e.width && q.y < e.y + e.height).sort((m, k) => m.width * m.height - k.width * k.height)[0];
      if (under) return { ...q, element: under, byPlace: true };
    }
    return q;
  }
  /** x, y in the last view → the screen's point. Off the view is refused (2026-12-18: it was moved to the screen's edge and done
   *  there, on whatever was at the edge). */
  function point(shot, px, py) {
    const x = num(px), y = num(py);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { error: "Give x and y (pixels in the last view) or an element from list_elements." };
    if (!shot) return { error: "Look at the screen first (look): x and y are pixels in the view." };
    if (x < 0 || y < 0 || x >= shot.width || y >= shot.height) return { error: "x " + Math.round(x) + ", y " + Math.round(y) + " is off the screen: the view is " + shot.width + "x" + shot.height + " pixels (x 0 to " + (shot.width - 1) + ", y 0 to " + (shot.height - 1) + "). Nothing was done." };
    return C.toScreen(x, y, shot, shot.bounds);
  }
  async function appAt(p) { try { return (p ? await native.appAt(p.x, p.y) : null) || (await native.frontApp()); } catch { return null; } }
  /** The feed's view for `who`: its newest frame when the screen changed since `who` last saw it (or `force`), else none. */
  async function see(who, o = {}) {
    let v = {}, noPic = "";
    try { v = await feed.view(who, o); } catch (e) { v = {}; noPic = String((e && e.message) || e) === NO_COVERS ? NO_COVERS : "The screen couldn't be seen just now."; }
    if (v.frame) shots.set(who, { width: v.frame.width, height: v.frame.height, bounds: v.frame.bounds });
    let front = null; try { front = await native.frontApp(); } catch { front = null; }
    return { pic: v.frame || null, front, noPic };
  }
  const viewText = (pic, front, lead = "", noPic = "") => (lead ? lead + " " : "") + (pic ? "The screen now, " + pic.width + "x" + pic.height + " (x and y in later steps are pixels in this view)." : noPic ? "No view: " + noPic : "The screen hasn't changed since your last view.") + (front ? " The app in front: " + C.shownName(front) + "." : "") + (pic ? " Covered in grey: Go Farther's own window and blocked apps." : "");
  /** Two answers about an app name the same running app (by pid when both have one). */
  const sameApp = (x, y) => !!x && !!y && (Number(x.pid) > 0 && Number(y.pid) > 0 ? Number(x.pid) === Number(y.pid) : C.shownName(x).toLowerCase() === C.shownName(y).toLowerCase());

  /**
   * THE CHAT'S PERMISSION MODE AT THE GATE (2026-12-18): with `ctx.gate`, a step that acts (C.ACTING_STEPS) waits before it is
   * done, and the chat is told which app it would touch (`gate`). "manual": until the person allowed that app this turn (a
   * grant, "once" or "chat"); "auto": every step, until the chat's safety check passed it. `ctx.passed`: the apps already
   * answered for this very step. Looking and listing never wait.
   */
  const held = (who, name, app, ctx) => {
    if (!ctx || (ctx.gate !== "manual" && ctx.gate !== "auto") || !C.ACTING_STEPS.includes(name)) return false;
    const passed = Array.isArray(ctx.passed) ? ctx.passed.map((x) => C.cleanApp(x).toLowerCase()) : [];
    if (passed.includes(C.cleanApp(app).toLowerCase())) return false;
    return ctx.gate === "auto" || !grantsOf(who).has(app);
  };
  const gateOf = (name, app) => ({ ok: false, gate: { app, step: name }, text: "Not done yet: waiting for this chat's permission check." });
  /** One step. → { ok, text, image?, ask?, gate?, error? }. `ctx.label`: the chat's name for the tag. */
  async function act(who, name0, args0 = {}, ctx = {}) {
    const name = C.base(name0);
    const a = args0 && typeof args0 === "object" && !Array.isArray(args0) ? args0 : {};
    if (!C.CHAT_TOOL_NAMES.includes(name)) return fail("There is no computer tool named " + String(name0).slice(0, 40) + ".");
    const s = C.cleanSettings(settings());
    if (s.mode === "none") return fail("App access is set to None. You can change it in Screen control → App access.");
    if (stopped.has(who)) return fail("The person stopped computer control. Don't use the computer again in this turn; say what you did and ask how to go on.");
    if (halted) return fail(HALT_TEXT);
    // (ONE AT A TIME: wait in line; the tag says who is waiting.)
    const h = line.holder();
    if (h && h.who !== who && typeof ctx.waiting === "function") { try { ctx.waiting(h.label || "another chat"); } catch { /* told */ } }
    const got = await line.take(who, ctx.label || "");
    if (!got) return fail("Another chat used the computer for too long, so this step was not done. Try again later.");
    if (stopped.has(who)) return fail("The person stopped computer control. Don't use the computer again in this turn.");
    if (halted) { line.release(who); show(); return fail(HALT_TEXT); }
    if (paused.has(who)) return fail("Paused: the person took over the mouse. Don't use the computer until they say to go on (they say so in the chat, or with Resume on the tag). End your turn and ask them.");
    line.touch(who);
    show();
    if (name === "look") {
      // (With seconds: wait up to that long for the screen to change, an app loading. The first look always gets a frame.)
      const sec = Math.min(WAIT_MAX_S, Math.max(0, num(a.seconds) || 0));
      let lead = "";
      if (sec > 0 && shots.has(who)) lead = (await feed.waitChange(who, sec * 1000)) ? "The screen changed." : "Nothing changed in " + sec + " s.";
      const { pic, front, noPic } = await see(who, { grid: a.grid === true, force: !shots.has(who) || unseen.has(who) });
      if (noPic) return fail(noPic);
      unseen.delete(who);
      return { ok: true, text: viewText(pic, front, lead) + (pic && a.grid === true ? " Grid lines every 100 pixels, labelled, to read positions." : ""), ...(pic ? { image: pic } : {}) };
    }
    if (name === "show_on_screen") {
      const p = target(who, a); if (p.error) return fail(p.error);
      if (overlay && typeof overlay.draw === "function") overlay.draw({ x: p.x, y: p.y, shape: a.shape === "arrow" ? "arrow" : "circle", label: String(a.label || "").slice(0, 80) });
      return { ok: true, text: "Shown on the screen for a few seconds" + (a.label ? ": " + String(a.label).slice(0, 80) : "") + "." };
    }
    // (WHICH APP the step touches: the one named, the one under the pointer's target, or the one in front.)
    let app = null, p = null;
    if (name === "open_app") { const why = C.appNameRefused(a.name); if (why) return fail(why); app = { name: C.cleanApp(a.name) }; }
    else if (name === "type" || name === "key" || name === "list_elements") {
      if (name === "key") { const k = C.parseKeys(a.keys || a.key); if (k.error) return fail(k.error); const why = C.keyRefused(k, platform); if (why) return fail(why); }
      try { app = await native.frontApp(); } catch { app = null; }
      // (GO FARTHER IN FRONT, live test on a Mac 2026-12-18: with the voice bubble open, or after the person clicked Go Farther,
      //  every typed step was refused as "Go Farther's own window" though TextEdit had just been opened. The app the steps were
      //  working in is brought back to the front first, then looked at again. 2026-12-19: only the running app a step last acted
      //  in, checked again as for any step, and brought forward by its pid: never opened by a name.)
      const back = lastApp.get(who);
      if (app && isSelf(app) && back) {
        const bd = C.decide({ settings: s, app: back, grants: grantsOf(who), self: !!isSelf(back), who });
        if (bd.verdict !== "allow" || typeof native.activate !== "function") return fail(SELF_TEXT);
        if (held(who, name, bd.app, ctx)) return gateOf(name, bd.app);
        try { await native.activate(back.pid, back.bundle || ""); } catch { /* looked at again below */ }
        await sleep(350);
        try { app = await native.frontApp(); } catch { app = null; }
        if (!sameApp(app, back)) return fail(SELF_TEXT + " (" + bd.app + " couldn't be brought back to the front: click in it first.)");
      }
    }
    else {
      // (A scroll with no place scrolls the middle of the screen.)
      const sh = shots.get(who);
      p = name === "scroll" && a.x === undefined && a.y === undefined && a.element === undefined && sh ? { x: Math.round(sh.bounds.x + sh.bounds.width / 2), y: Math.round(sh.bounds.y + sh.bounds.height / 2) } : target(who, a);
      if (p.error) return fail(p.error);
      app = await appAt(p);
    }
    if (!app) return fail("Couldn't tell which app is there. Look at the screen and try again.");
    const d = C.decide({ settings: s, app, grants: grantsOf(who), self: !!isSelf(app), step: name, who });
    if (d.verdict === "off" || d.verdict === "self" || d.verdict === "blocked") return fail(d.why);
    // (A NEVER-THESE APP'S NAME TYPED WHERE TEXT STARTS PROGRAMS, 2026-12-20: found on GitHub's real Windows, the voice's screen
    //  helper asked for Credential Manager typed its name into Windows Search and clicked the result. Into Search, Start, the Run
    //  box, the address bar, Spotlight or a terminal, a blocked app's name is refused before anyone is asked.)
    if (name === "type") {
      const hit = C.launcherBlockedName(app, a.text, s);
      if (hit) return fail(hit + " is on the never-these list (Screen control → App access), so Go Farther never opens it, not through Search, Start or the Run box either. Don't try another way: tell the person they can open it themselves.");
    }
    if (d.verdict === "ask") return askOf(who, name, d);
    if (held(who, name, d.app, ctx)) return gateOf(name, d.app);
    // (A STEP THAT SENDS OR DELETES: a few seconds with a Stop first. Return in an app that isn't a terminal sends too.)
    const risky = C.riskyStep(name, C.isShell(app) && !a.risky ? { ...a, text: "", keys: "" } : a, p && p.element);
    if (risky && overlay && typeof overlay.countdown === "function") {
      const go = await overlay.countdown(riskyMs, risky === "send" ? "Sending" : "Deleting");
      if (!go) { stopped.add(who); stoppedAt.set(who, now()); lastStopped = who; show(); return fail("The person stopped this step (it would have " + (risky === "send" ? "sent a message" : "deleted something") + "). Don't try it again; ask them."); }
    } else if (risky) await sleep(riskyMs);
    if (stopped.has(who) || halted) return fail("The person stopped computer control.");
    // (THE APP IS LOOKED AT AGAIN AFTER THE COUNTDOWN, 2026-12-19: another app could come to the front meanwhile, and the
    //  message went there. Nothing is sent when the app there changed or may no longer be used.)
    if (risky) {
      let now2 = null;
      try { now2 = p ? await appAt(p) : await native.frontApp(); } catch { now2 = null; }
      const d2 = now2 ? C.decide({ settings: s, app: now2, grants: grantsOf(who), self: !!isSelf(now2), step: "", who }) : null;
      if (!sameApp(now2, app) || !d2 || d2.verdict !== "allow") return fail("The app in front changed during the countdown; nothing was sent. Look at the screen again.");
    }
    // (The person took the mouse during the pause: the step that sends or deletes is not done. Found on a real Mac, 2026-12-18:
    //  moving to the tag's Stop paused the chat, the pause ran out, and the step went ahead.)
    if (risky && paused.has(who)) return fail("Paused: the person took over the mouse during the pause, so this step (it would have " + (risky === "send" ? "sent a message" : "deleted something") + ") was not done. Don't use the computer until they say to go on.");
    let typed = "";
    try {
      const quiet = (ms) => takeover.ours(p ? p.x : NaN, p ? p.y : NaN, now() + ms);
      if (name === "list_elements") {
        quiet(0);
        const r = (await native.elements()) || { elements: [] };
        const list = (Array.isArray(r.elements) ? r.elements : []).filter((e) => e && Number.isFinite(e.x) && Number.isFinite(e.y) && e.width > 0 && e.height > 0).slice(0, 300).map((e, i) => ({ id: i + 1, name: String(e.name || "").slice(0, 80), role: String(e.role || "").slice(0, 30), x: e.x, y: e.y, width: e.width, height: e.height }));
        elements.set(who, list);
        let shot = shots.get(who);
        if (!shot) { const v = await see(who, { force: true }); shot = shots.get(who); if (!shot) return fail(v.noPic || "Look at the screen first."); }
        const lines = list.map((e) => { const c = C.toShot(Math.round(e.x + e.width / 2), Math.round(e.y + e.height / 2), shot, shot.bounds); return c ? e.id + ". " + (e.role || "item") + (e.name ? " \"" + e.name + "\"" : "") + " at " + c.x + "," + c.y : ""; }).filter(Boolean);
        return { ok: true, text: "Buttons and fields of " + d.app + " (" + lines.length + "; positions are pixels in your last view; click one by its number with element):\n" + (lines.join("\n") || "(none found: use the view)") };
      }
      // (A stop or the person's hand on the mouse just before the step: it isn't done. A paste already under way can't be
      //  taken back.)
      if (stopped.has(who) || halted) return fail("The person stopped computer control.");
      if (paused.has(who)) return fail("Paused: the person took over the mouse. Don't use the computer until they say to go on.");
      // (GO FARTHER'S OWN WINDOW NEVER GETS A TYPED TEXT OR KEY PRESS, 2026-12-20: they go to whatever is in front, so the app in
      //  front is read once more just before, and nothing is typed or pressed when Go Farther came to the front meanwhile or
      //  another app did.)
      if (name === "type" || name === "key") {
        let last = null; try { last = await native.frontApp(); } catch { last = null; }
        if (!last) return fail("Couldn't tell which app is in front just before the step; nothing was typed or pressed. Look at the screen and try again.");
        if (isSelf(last)) return fail(SELF_TEXT);
        if (!sameApp(last, app)) return fail("The app in front changed just before the step (" + C.shownName(last) + " is in front now); nothing was typed or pressed. Look at the screen again.");
      }
      if (name === "open_app") {
        quiet(1500); await native.openApp(app.name); await sleep(900);
        // (THE APP THAT CAME TO THE FRONT is checked too, audit 2026-12-18: a name that isn't the blocked one's, such as a bundle
        //  id or a file name, may still open a blocked app. It is hidden again and the step refused.)
        let opened = null; try { opened = await native.frontApp(); } catch { opened = null; }
        if (opened && !isSelf(opened)) {
          const od = C.decide({ settings: s, app: opened, grants: grantsOf(who), step: name, who });
          if (od.verdict === "blocked") {
            try { if (typeof native.hideApp === "function") await native.hideApp(opened.pid); } catch { /* left open */ }
            return fail(od.why);
          }
        }
      }
      else if (name === "type") {
        // (By paste, 2026-12-18: computer-native.js. clear: select all and delete first. The field is read back after.)
        const t = String(a.text == null ? "" : a.text), clear = a.clear === true || a.clear === "true";
        if (!t && !clear) return fail("Give the text to type.");
        if (t.length > TYPE_MAX) return fail("That is too much to type at once (" + TYPE_MAX + " characters at most).");
        quiet(1500);
        // (Pasting presses no Escape: the person's Esc twice still stops it meanwhile.)
        const r = await native.type(t, { clear });
        typed = C.typedCheck(t, r);
      }
      else if (name === "key") {
        const k = C.parseKeys(a.keys || a.key); if (k.error) return fail(k.error);
        { const why = C.keyRefused(k, platform); if (why) return fail(why); }
        const times = Math.min(20, Math.max(1, Math.round(num(a.repeat) || 1)));
        quiet(300);
        // (Its own Escapes, counted: those many are not the person's.)
        const own = k.key === "escape" ? times : 0;
        if (own) { ownEsc = own; ownKeysUntil = Infinity; }
        try { await native.key(k.mods, k.key, times); } finally { if (own) ownKeysUntil = now() + OWN_KEYS_GRACE_MS; }
      }
      else if (name === "scroll") { const dx = Math.round(num(a.dx) || 0), dy = Math.round(num(a.dy) || 0); const dir = String(a.direction || ""); const amt = Math.min(50, Math.max(1, Math.round(num(a.amount) || 5))); const sx = dx || (dir === "left" ? -amt : dir === "right" ? amt : 0), sy = dy || (dir === "up" ? -amt : dir === "down" ? amt : sx ? 0 : amt); quiet(600); await native.scroll(p.x, p.y, sx, sy); }
      else if (name === "drag") {
        if (!Number.isFinite(num(a.to_x)) || !Number.isFinite(num(a.to_y))) return fail("Give to_x and to_y: where to drop, in the view's pixels.");
        const q = point(shots.get(who), a.to_x, a.to_y);
        if (q.error) return fail("The drop point: " + q.error);
        // (Where it is dropped is checked like where it starts, 2026-12-18: Go Farther's own window was not refused there, and an
        // app Limited doesn't list was not asked about.)
        const dropApp = (await appAt(q)) || app;
        const dd = C.decide({ settings: s, app: dropApp, grants: grantsOf(who), self: !!isSelf(dropApp), who });
        if (dd.verdict === "off" || dd.verdict === "self" || dd.verdict === "blocked") return fail(dd.why);
        if (dd.verdict === "ask") return askOf(who, name, dd);
        if (dd.app !== d.app && held(who, name, dd.app, ctx)) return gateOf(name, dd.app);
        takeover.ours(q.x, q.y, now() + 1500);
        // (A click is what takes over, 2026-12-21: the step's own button presses are never the person's, however slow it is.)
        takeover.press(true);
        try { await native.drag(p.x, p.y, q.x, q.y); } finally { takeover.press(false, now()); }
      } else {
        const button = name === "right_click" ? "right" : "left", count = name === "double_click" ? 2 : 1;
        quiet(500);
        const mods = a.modifiers ? C.parseKeys(String(a.modifiers) + "+a").mods || [] : [];
        takeover.press(true);
        try { await native.click(p.x, p.y, button, count, mods); } finally { takeover.press(false, now()); }
      }
    } catch (e) { return fail("The step couldn't be done on this computer: " + String((e && e.message) || e).slice(0, 300)); }
    line.touch(who);
    await sleep(settleMs);
    // (A NEVER-THESE APP THAT CAME TO THE FRONT AFTER ANY STEP, 2026-12-20: a click on a search result, a shortcut or a link can
    //  open one too, not only open_app. It is put away again (as for open_app) and the step reported as refused.)
    if (C.ACTING_STEPS.includes(name) && name !== "open_app") {
      let after = null; try { after = await native.frontApp(); } catch { after = null; }
      if (after && !isSelf(after)) {
        const ad = C.decide({ settings: s, app: after, step: name, who });
        if (ad.verdict === "blocked") {
          try { if (typeof native.hideApp === "function") await native.hideApp(after.pid); } catch { /* left open */ }
          unseen.add(who);
          return fail(ad.why + " It came to the front after that step and was put away again. Don't try another way to it: tell the person they can open it themselves.");
        }
      }
    }
    const { pic, front, noPic } = await see(who);
    if (pic) unseen.delete(who); else unseen.add(who);
    // (The app to bring back later: the one really in front now, when it may be used.)
    if (C.ACTING_STEPS.includes(name)) {
      const fd = front && !isSelf(front) ? C.decide({ settings: s, app: front, grants: grantsOf(who), step: "", who }) : null;
      if (fd && fd.verdict === "allow" && Number(front.pid) > 0) lastApp.set(who, { name: String(front.name || ""), pid: Number(front.pid), ...(front.bundle ? { bundle: String(front.bundle) } : {}), ...(front.process ? { process: String(front.process) } : {}) });
      else if (front && !isSelf(front)) lastApp.delete(who);
    }
    return { ok: true, text: viewText(pic, front, "Done: " + name.replace("_", " ") + (p && p.element && !p.byPlace ? " on \"" + p.element.name + "\"" : "") + " in " + d.app + "." + typed + (pic ? " Check in the view that it worked." : ""), noPic), ...(pic ? { image: pic } : {}) };
  }

  return {
    act,
    /** The person's answer to "Coder (or, for the voice, Go Farther) wants to use Excel. Allow?": "once" | "chat". */
    grant(who, app, scope) {
      // (A terminal: the answer is for this turn's looking and clicking, and for ONE typed text or key press, never "always".
      //  2026-12-19: the typed text only when the question was asked by a typed text or key press there; an Allow asked by
      //  open_app or a click leaves the next typed text to ask. The step is the one this app remembered asking, never a
      //  caller's word.)
      const step = askedOf(who).get(askKey(app)) || "";
      askedOf(who).delete(askKey(app));
      const typing = step === "type" || step === "key";
      if (C.isShell(app)) { const ok = grantsOf(who).give(app, "once"); return typing ? grantsOf(who).give(app, "step") : ok; }
      // (Explorer's Run box and address bar, Search: that one typed text only.)
      if (C.typeAsks(app) && typing) return grantsOf(who).give(app, "step");
      return grantsOf(who).give(app, scope === "chat" ? "chat" : "once");
    },
    /** A chat's turn ended (or the voice bubble closed): its "once" answers go, it lets the next in line go, a stop is cleared. */
    endTurn(who) { if (grants.has(who)) grants.get(who).endTurn(); stopped.delete(who); stoppedAt.delete(who); elements.delete(who); lastApp.delete(who); asked.delete(who); line.release(who); show(); },
    /**
     * THE STEP ENDED, SO THE "USING YOUR COMPUTER" TAG AND EDGE GO (owner-approved 2026-12-20: after a voice step failed they
     * stayed on). `who` lets go of the computer without ending its turn: its answers, its stop and its pause are kept. The
     * voice's own steps let go after each step, every way it ends (computer-tools.js); the screen helper when its task waits
     * or ends (screen-agent.js); and both when the voice's line closes and when the app quits (main.js).
     */
    letGo(who) { const h = line.holder(); if (!h || h.who !== who) return false; keepPause = true; try { line.release(who); show(); } finally { keepPause = false; } return true; },
    /** A chat was closed or removed: everything of it goes. */
    forget(who) { feed.forget(who); unseen.delete(who); grants.delete(who); lastApp.delete(who); asked.delete(who); elements.delete(who); shots.delete(who); stopped.delete(who); stoppedAt.delete(who); paused.delete(who); line.release(who); show(); },
    /** The person said to go on (a new message in that chat, the voice, or Resume on the tag). */
    // (Resume on the tag names no one: the caller holding the computer, or every pause when none holds it.)
    // (2026-12-19: it also ends the stop that holds everyone after a Stop. Resume on the tag (no one named) ends the voice's own
    //  stop too, as the voice has no turns to end it.)
    resume(who) {
      const wasHalted = !!halted;
      halted = null;
      if (!who) { stopped.delete("voice"); stoppedAt.delete("voice"); }
      const h = line.holder();
      const k = who || (h && paused.has(h.who) ? h.who : null);
      if (k ? !paused.delete(k) : !paused.size) { if (wasHalted) show(); return wasHalted; }
      if (!k) paused.clear();
      takeover.reset(); show(); return true;
    },
    /** Stop now: Esc twice, the voice key, the tag's Stop. The holder's later steps are refused until its turn ends; no one
     *  else's are done until the person says to go on (resume). */
    stop() { const h = line.holder(); if (!h) return false; stopped.add(h.who); stoppedAt.set(h.who, now()); lastStopped = h.who; halted = { at: now() }; paused.delete(h.who); if (overlay && typeof overlay.cancelCountdown === "function") overlay.cancelCountdown(); line.release(h.who); show(); return true; },
    /** When `who` was stopped (0 when it isn't). */
    stoppedAt: (who) => (stopped.has(who) ? stoppedAt.get(who) || 0 : 0),
    /** When the stop that holds everyone now was made (0 when none does). */
    halted: () => (halted ? halted.at || 1 : 0),
    /** The real mouse: a click (any button) is the person taking over at once; a move alone never is (owner, 2026-12-21: "the
     *  mouse is too sensitive"). The app's own clicks, made within a step, aren't counted. */
    mouse(x, y, at = now(), click = false) {
      const before = lastHolder;
      const h = line.holder();
      if (!h || paused.has(h.who)) return false;
      if (!click) return false;
      // (The holder changed just now, an idle one let go: watching starts afresh.)
      if (h.who !== before) { takeover.reset(); return false; }
      const theirs = takeover.click(at);
      if (theirs) { paused.set(h.who, { who: h.who, at }); show(); }
      return theirs;
    },
    /** Esc: twice stops. */
    escape(at = now()) {
      if (!line.holder()) return false;
      if (at > ownKeysUntil) ownEsc = 0;
      else if (ownEsc > 0) { ownEsc--; return false; } // (one the step itself pressed)
      return esc.down(at) ? this.stop() : false;
    },
    holder: () => line.holder(),
    /** LIVE VIDEO (computer-feed.js "live-video"): every changed frame, as it comes, for a model that takes a video stream. → stop(). */
    watch(fn) { return feed.stream(fn); },
    feed,
    waiting: () => line.waiting(),
    /** `who`'s pause; with no one named, the holder's (or any). */
    paused(who) { const h = line.holder(); const p = who ? paused.get(who) : (h && paused.get(h.who)) || paused.values().next().value; return p ? { ...p } : null; },
    /** With `who`: whether it is stopped. With no one: the last caller stopped that still is, or null. */
    stopped(who) { if (who) return stopped.has(who); return lastStopped !== null && stopped.has(lastStopped) ? lastStopped : stopped.size ? [...stopped].pop() : null; },
    platform,
  };
}

module.exports = { makeComputer, SETTLE_MS, NO_COVERS, HALT_TEXT };
