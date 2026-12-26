// VOICE MODE'S OVERLAY (owner, 2026-12-17): the wave, its controls, the microphone, and the line to the
// voice model (xAI's Grok Voice, speech to speech, over a WebSocket with a token that works for one connection only).
// The rules with no screen are in voice-logic.js; the app's side in voice.js and main.js.
//   - The line is connected only while someone talks (VoiceLogic.makeLine): the person starts talking, it connects and sends
//     what was said from just before; after VoiceLogic.QUIET_MS of quiet it hangs up, and the wave stays (after
//     VoiceLogic.ANSWER_WAIT_MS while the voice waits on a question it asked, 2026-12-20). Each new connection
//     gets a short summary of the talk so far. "Always connected" keeps it up while the bubble is open.
//   - No nudges (owner, 2026-12-20; replaces the one check-in of 2026-12-18): the voice talks only when the person spoke, or
//     when a Coder report or question arrives. xAI's idle timer is always off (VoiceLogic.TURN_DETECTION); an answer the app
//     did not ask for and that no speech started (xAI's idle check-in, or anything else) is cancelled and never played.
//   - Spoken progress (2026-12-18): while Coder works on what the voice sent it, a short line of what it is doing now
//     (VoiceLogic.makeProgress, progressLine, from the chat's latest step), said word for word with force_message; never
//     while someone speaks; it stops when the turn ends, on mute, on a switch, or when the person says stop (stop_updates).
//   - Mute: the microphone sends nothing and the wave goes flat; nothing connects for talking, but the AI can still speak.
//   - Reports (the picked chat only): its answer, approval or problem goes to the voice as CODER'S REPORT, material it
//     retells in a sentence or three, never reads out (VoiceLogic.retell); the line connects for it so they can answer.
//   - Transcript (owner-approved, 2026-12-17): a pill at the end of the right side, off by default. Open, the darkness rises
//     higher, the talk floats on it above the wave (no box) and the wave turns white. The talk is kept on this computer.
//   - ONE CHAT AT A TIME (owner, 2026-12-17; mockup scratchpad voice/pick.html): a pill above the wave, "Talking in <chat> ▾";
//     its menu has New chat ⌘N, then Recent: the 5 newest chats with ⌘1–⌘5, a ✓ on the picked one and a dim "working" or
//     "needs you". A switch (click, keys, or by voice) sends the voice new instructions and the chat's recent messages.
//     Another chat that needs the person shows as a line above ("<chat> needs you · Switch ⌘N", amber dot) and is said once,
//     word for word, with xAI's force_message. The right-side pills are the picked chat's own settings.
//   - Resumption: a talk reopened within 30 minutes goes on where it was on xAI's side (?conversation_id=); otherwise the
//     app's short summary is sent.
//   - TALKED OVER (2026-12-18): when the person starts talking while an answer plays, the playback stops at once and the voice
//     model is told what was really heard (conversation.item.truncate with the ms played, VoiceLogic.interruptMessages;
//     xAI's server VAD cancels an answer still being made itself, and response.cancel follows only if it is still in progress
//     VoiceLogic.CANCEL_WAIT_MS later); late audio of that answer is dropped, and its Transcript line is
//     cut to about the heard part. A force_message line ("<chat> needs you.") is never cut.
(function () {
  "use strict";
  const L = window.VoiceLogic;
  const app = window.voiceApp || null;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const CH = '<span class="ch">&#9662;</span>';
  const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  const MIC_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M4 4l16 16"/></svg>';
  const VOICE_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/></svg>';
  // (The Transcript's icon, owner 2026-12-19: a speech bubble with two lines of text.)
  const TX_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H10l-4 4v-4H4z"/><path d="M8 9h8M8 12h5"/></svg>';
  const GT = '<span class="gt" aria-hidden="true">&#8250;</span>';
  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7c2 0 3.7.7 5.1 1.6M22 12s-3.6 7-10 7c-2 0-3.7-.7-5.1-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
  const SCREEN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>';
  // (The update icon, owner 2026-12-19: an arrow down to a line; a small dot on it.)
  const UPD_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>';
  // (The Settings icon, owner 2026-12-20: a gear.)
  const GEAR_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
  const MODE_NAME = { manual: "Manual", plan: "Plan", auto: "Auto" };
  const EFFORT_NAME = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high" };

  /** The tools that send the person's request to a chat (they carry the person's own words). */
  const SENDS = new Set(["send_to_chat", "start_chat"]);
  const S = {
    sentAt: {}, // (chat → when the voice last sent to it: the person's words after that go with the next message)
    open: false, settings: { voice: "eve", voiceModel: "grok-voice-3.0", speed: 1, volume: 80, alwaysConnected: false },
    pick: { models: [{ id: "grok-4.7", name: "Grok", efforts: ["low", "medium", "high", "xhigh"] }], model: "grok-4.7", effort: "medium", mode: "manual" },
    tools: [], muted: false, menu: "", note: "", history: [], reports: [], transcript: false, screen: false, instr: "", pin: "", hov: "", sub: "", hide: false,
    level: 0, aiLevel: 0, aiBusy: false, calls: 0, callsInResponse: false, loudCall: false, leakCut: new Set(),
    // (One chat at a time: the picked chat ("" is New chat), the Recent list, the other chat that needs the person, the words
    // the voice should hear right, the picked chat's messages to seed, xAI's conversation for resuming, alerts said this time.)
    target: { chat: "", title: "" }, chats: [], alert: null, terms: [], items: [], conv: null, said: new Set(), force: [], mac: true, openedAt: 0,
    // (Talked over: the answer being made, the force_message lines' items and responses, the answers cut and what of them
    // was heard, the responses whose late audio is dropped, and each answer's words so far.)
    resp: "", forced: new Set(), forcedResp: new Set(), forceNext: 0, cut: new Map(), dropResp: new Set(), dropAnon: false, tx: new Map(),
    // (No nudges: Coder is working on what the voice sent it; our response.create sent and not yet started; the person talking
    // on xAI's side; they talked since the last answer started; xAI's idle event came; the answers cancelled as unasked.)
    coderBusy: false, progN: 0, asked: 0, inSpeech: false, spokeSinceDone: false, idleHit: false, unasked: new Set(),
    // (Coder in the voice view, 2026-12-19: its state, its logo's place and glow, its window's place; the app's update.)
    coder: { state: "open", glow: "", logo: null, rect: null }, update: { state: "none" },
    // (What's new in Go Farther after the app updated, 2026-12-20: { version, fixed, new, auto } while unseen, else null.)
    news: null,
    // (All updates in that box, 2026-12-20: { version, versions, open: { <version>: true } } while shown, else null.)
    allUpd: null,
    // (The app's sign-in, stage 2 2026-12-19: signed out, the sign-in card shows and nothing listens or connects.)
    account: { signedIn: true },
    // (The panels' deeper levels (2026-12-19): the tab open a level below S.sub, the + list of apps, the microphone's state.)
    sub2: "", picker: false, mic: "",
    // (Waiting on its own question, 2026-12-20: the voice asked the person something (an app's "Allow?", Coder's approval or
    //  plan read out, a tool's `ask` or `needs`), so the line waits L.ANSWER_WAIT_MS of quiet, not QUIET_MS.)
    awaiting: false,
  };
  const signedIn = () => !S.account || S.account.signedIn !== false;

  // ── DRAWING ──
  function pill(id, label, extra = "") { return '<button type="button" class="pill' + extra + '" data-pill="' + id + '" aria-haspopup="true" aria-expanded="' + (S.menu === id) + '">' + label + "</button>"; }
  function popFor(id) {
    if (S.menu !== id) return "";
    const it = (attr, val, label, on, more = "") => '<div class="it' + (on ? " is-on" : "") + '" role="menuitem" ' + attr + '="' + esc(val) + '">' + esc(label) + more + "</div>";
    if (id === "vmodel") return '<div class="pop" role="menu">' + L.VOICE_MODELS.map((m) => it("data-vmodel", m.id, m.name, m.id === S.settings.voiceModel)).join("") + "</div>";
    if (id === "voice") return '<div class="pop voices" role="menu"><div class="hd">' + L.VOICES.length + " voices</div>" + L.VOICES.map((v) => it("data-voice", L.voiceId(v), v, L.voiceId(v) === S.settings.voice, '<button type="button" class="play" data-play="' + esc(L.voiceId(v)) + '" aria-label="Play a sample of ' + esc(v) + '">&#9654;</button>')).join("") + "</div>";
    if (id === "speed") return '<div class="pop slider">Speaking speed: ' + L.clampSpeed(S.settings.speed).toFixed(1) + '&times;<input type="range" min="0.7" max="1.5" step="0.1" value="' + L.clampSpeed(S.settings.speed) + '" data-speed aria-label="Speaking speed"><div class="row"><span>0.7&times;</span><span>1.5&times;</span></div></div>';
    if (id === "volume") return '<div class="pop slider">Volume: ' + L.clampVolume(S.settings.volume) + '%<input type="range" min="0" max="100" step="1" value="' + L.clampVolume(S.settings.volume) + '" data-volume aria-label="Voice volume"><div class="row"><span>0</span><span>100%</span></div></div>';
    const m = S.pick.models.find((x) => x.id === S.pick.model) || S.pick.models[0] || { efforts: [] };
    if (id === "model") return '<div class="pop" role="menu">' + S.pick.models.map((x) => it("data-model", x.id, x.name, x.id === S.pick.model)).join("") + "</div>";
    if (id === "effort") return '<div class="pop" role="menu">' + (m.efforts || []).map((e) => it("data-effort", e, EFFORT_NAME[e] || e, e === S.pick.effort)).join("") + "</div>";
    if (id === "mode") return '<div class="pop" role="menu">' + ["manual", "plan", "auto"].filter((x) => x !== "auto" || !S.pick.autoOff).map((x) => it("data-mode", x, MODE_NAME[x], x === S.pick.mode)).join("") + "</div>";
    return "";
  }
  // (Screen control is on when the voice has the screen Model's full set: with it off only do_on_screen stays, to say why.)
  const screenTools = () => Array.isArray(S.tools) && S.tools.some((t) => t && (t.name === "stop_screen_task" || t === "stop_screen_task"));
  /** The right side's words fit, or the Screen control button shows its icon alone. */
  // THE MENU ON THE LEFT (owner-approved mockup A, 2026-12-19; rearranged by the owner the same day): a column of icons that
  // can be dragged anywhere. Top to bottom: the eye (hides every control but itself while the talk goes on), Voice (the
  // wave icon: a voice icon, not a settings one, owner's word), and Screen control (only while computer control is on).
  // Pointing at Voice shows a small panel with three rows, Voice, Speed and Volume, each with its value; pointing at a row
  // (or clicking it) opens that row's own panel beside the first one. Leaving the menu closes both; a click keeps them
  // (another click, or Esc, closes). The microphone and the Transcript are at the bottom, left of the wave; the chat's
  // model, effort and mode at the bottom right, "Talking in" above them.
  // (STAGE 3 OF THE VOICE-FIRST APP, owner 2026-12-19: the menu is the eye, Voice, Screen control, the update icon when there is
  //  one, then Profile; every panel is little floating tabs (voice-panels.js draws Screen control's and Profile's).)
  // (SETTINGS, owner 2026-12-20: a gear above Profile; Appearance and Language, moved here from Coder's Settings.)
  const RAIL_PANELS = new Set(["voice", "screen", "update", "settings", "profile"]);
  const Panels = window.VoicePanels.make({ S, app, redraw: () => { if (S.place) drawControls(); else drawRail(); }, screenTools: () => screenTools(), modeChanged: (k) => modeChanged(k) });
  /** App access changed in the panel: the voice's tools read again (None has no screen tools), Screen control off with None. */
  function modeChanged(k) {
    if (k === "none" && S.screen) S.screen = false;
    // (The menu shows it at once; the open line gets it with the debounced update below.)
    if (app) app.state().then((st) => { if (st && Array.isArray(st.tools)) { S.tools = st.tools; drawRail(); } }).catch(() => {});
    screenChanged();
    drawRail();
  }
  // SCREEN SETTINGS CHANGED DURING A CALL (owner-approved, 2026-12-20, found live: App access None → Full, and the voice still
  // said "App access is off on this computer"). The line's tools and instructions were set when it opened. Now any change
  // (App access here or in Settings, the lists, the screen helper's model or effort, the permissions; main says so with
  // voice:screenChanged) reads the tools again and, with a line open, sends one session.update with the fresh tools and
  // instructions: no response.create, so the voice says nothing. Changes close together (SCREEN_REFRESH_MS) send one update.
  let screenTimer = null;
  function screenChanged() {
    if (screenTimer) clearTimeout(screenTimer);
    screenTimer = setTimeout(async () => {
      screenTimer = null;
      if (!S.open || !app) return;
      const seq = openSeq;
      const st = await app.state().catch(() => null);
      if (seq !== openSeq || !S.open || !st || !Array.isArray(st.tools)) return;
      S.tools = st.tools; drawRail();
      if (W.ready) W.send(L.screenUpdate(S.tools, S.instr ? withLine(S.instr) : null));
    }, L.SCREEN_REFRESH_MS);
  }
  /** Whether there is an update to show (the icon shows then, or while there are unseen notes). */
  const hasUpdate = () => !!S.update && ["available", "downloading", "ready"].includes(S.update.state);
  /** WHAT'S NEW IN GO FARTHER (owner, 2026-12-20: "the release notes gotta go in the control center not coder"): after the app
   *  updated, its notes are unseen until Got it. Meanwhile the update icon shows (with its dot) even with no update pending,
   *  and its panel has a "What's new ›" tab whose box opens beside it: the title, the Fixed and New lists in a box that scrolls
   *  and fits above the bottom controls and clear of Coder's window (fitPanel), See all updates and Got it. The box opens by
   *  itself once after the update (autoNews).
   *  ALL UPDATES (owner-approved mock-up, 2026-12-20; nothing opens in the browser): See all updates turns the same box into
   *  "‹ Back to what's new", "All updates", then every version the app carries, newest first (whats-new.js all()), in a list
   *  that scrolls: this version open with its "this version" tag and its New and Fixed lists, older ones folded rows that open
   *  and close on a click (› folded, ⌄ open). Done closes the box (still unseen until Got it); Back returns to the short box. */
  const hasNews = () => !!S.news && typeof S.news.version === "string" && !!((S.news.fixed || []).length || (S.news.new || []).length);
  const showUpd = () => hasUpdate() || hasNews();
  const NEWS_TITLE = (v) => "What\u2019s new in Go Farther " + v;
  function newsTab() {
    return '<div class="tab rw' + (S.sub === "news" ? " on" : "") + '" role="menuitem" aria-haspopup="true" aria-expanded="' + (S.sub === "news") + '" data-sub="news"' + (S.sub === "news" ? " data-anchor" : "") + '><span class="nm">What\u2019s new</span><span class="v">' + esc(S.news.version) + "</span>" + GT + "</div>";
  }
  function allBox() {
    const a = S.allUpd, cur = a.version;
    const sec = (t, l) => Array.isArray(l) && l.length ? '<div class="nh">' + t + "</div><ul>" + l.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "";
    const rows = a.versions.map((v) => {
      const open = !!a.open[v.version];
      return '<div class="uv' + (open ? " o" : "") + '" data-ver-row="' + esc(v.version) + '"><button type="button" class="avh" data-ver="' + esc(v.version) + '" aria-expanded="' + open + '"><span class="avn">' + esc(v.version) +
        (v.version === cur ? '<i class="tag">this version</i>' : "") + '</span><b aria-hidden="true">' + (open ? "\u2304" : "\u203a") + "</b></button>" +
        (open ? '<div class="avb">' + sec("New", v.new) + sec("Fixed", v.fixed) + "</div>" : "") + "</div>";
    }).join("");
    return '<div class="rp sub fbox news all" data-panel="news" data-lv="2" data-up data-dy="-6" role="dialog" aria-label="All updates">' +
      '<button type="button" class="bk" data-news-back>\u2039 Back to what\u2019s new</button><div class="dt">All updates</div><div class="dx">Every version of Go Farther, newest first.</div>' +
      '<div class="nb aul" data-fit data-keep="aul">' + (rows || '<div class="none">No update notes yet.</div>') + "</div>" +
      '<button type="button" class="bt" data-news-done>Done</button></div>';
  }
  function newsBox() {
    if (S.allUpd) return allBox();
    const n = S.news;
    const sec = (t, l) => Array.isArray(l) && l.length ? '<div class="nh">' + t + "</div><ul>" + l.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "";
    return '<div class="rp sub fbox news" data-panel="news" data-lv="2" data-up data-dy="-6" role="dialog" aria-label="' + esc(NEWS_TITLE(n.version)) + '">' +
      '<div class="dt">' + esc(NEWS_TITLE(n.version)) + '</div><div class="dx">Go Farther updated. Here\u2019s what changed.</div>' +
      '<div class="nb" data-fit data-keep="nb">' + sec("Fixed", n.fixed) + sec("New", n.new) + "</div>" +
      '<div class="dr"><button type="button" class="bt gh" data-news-all>See all updates</button><button type="button" class="bt" data-news-ok>Got it</button></div></div>';
  }
  /** Opened by itself once after the update (signed in, the menu shown): the update panel kept open with the box beside it. */
  function autoNews() {
    if (!hasNews() || !S.news.auto || !S.open || !signedIn() || S.hide) return;
    S.news = { ...S.news, auto: false };
    S.pin = "update"; S.hov = ""; S.sub = "news"; S.sub2 = ""; S.menu = "";
    if (app && app.newsOpened) app.newsOpened().catch(() => {});
    drawControls();
  }
  /** THE UPDATE PANEL (owner, 2026-12-19: updates belong to Go Farther): "Go Farther <version> is ready", then Download (or
   *  Download from the website on an unsigned Mac), "Downloading… 45%", or Restart to update. */
  function updatePanel() {
    const u = S.update || {};
    // (As little floating tabs too, owner 2026-12-19: the version, then the one thing to do.)
    if (!hasUpdate()) return '<div class="rp rs ft" data-panel="update" data-lv="1" role="menu" aria-label="What\u2019s new">' + newsTab() + "</div>" + (S.sub === "news" ? newsBox() : "");
    const head = '<div class="tab uh">Go Farther ' + esc(u.version || "") + " is ready</div>";
    const act = u.state === "downloading" ? '<div class="tab ub busy" role="status">Downloading\u2026 ' + Math.max(0, Math.min(100, Math.round(Number(u.percent) || 0))) + "%</div>"
      : u.state === "ready" ? '<div class="tab ub" role="menuitem" data-upd>Restart to update</div>'
      : '<div class="tab ub" role="menuitem" data-upd>' + (u.manual ? "Download from the website" : "Download") + "</div>";
    // (Why the last try didn't finish, 2026-12-22: before, it went back to Download without a word.)
    const err = u.state === "available" && u.error ? '<div class="tab uh ue" role="status">' + esc(u.error) + "</div>" : "";
    return '<div class="rp rs ft" data-panel="update" data-lv="1" role="menu" aria-label="Update">' + head + err + act + (hasNews() ? newsTab() : "") + "</div>" + (hasNews() && S.sub === "news" ? newsBox() : "");
  }
  const SUBS = ["voice", "speed", "volume"];
  const railBtn = (id, icon, label, on = false, extra = "") => '<button type="button" class="rb' + (on ? " on" : "") + (S.pin === id ? " pin" : "") + extra + '" data-rail="' + id + '" data-tip="' + esc(label) + '" aria-label="' + esc(label) + '"' + (RAIL_PANELS.has(id) ? ' aria-haspopup="true" aria-expanded="' + ((S.pin || S.hov) === id) + '"' : ' aria-pressed="' + on + '"') + ">" + icon + "</button>";
  const subValue = (id) => id === "voice" ? L.voiceName(S.settings.voice) : id === "speed" ? L.clampSpeed(S.settings.speed).toFixed(1) + "\u00d7" : L.clampVolume(S.settings.volume) + "%";
  const SUB_NAME = { voice: "Voice", speed: "Speed", volume: "Volume" };
  function railPanel(vm) {
    const id = S.pin || S.hov;
    if (id !== "update" || S.sub !== "news" || !hasNews()) S.allUpd = null; // (All updates closed: the next opening is the short box)
    if (!RAIL_PANELS.has(id) || S.hide) return "";
    if (id === "update") return showUpd() ? updatePanel() : "";
    if (id === "screen" || id === "profile" || id === "settings") return Panels.panel(id);
    // (THE VOICE PANEL AS FLOATING TABS, owner 2026-12-19: its three rows are separate pills; the open one white.)
    const rows = SUBS.map((k) => '<div class="tab rw' + (S.sub === k ? " on" : "") + '" role="menuitem" aria-haspopup="true" aria-expanded="' + (S.sub === k) + '" data-sub="' + k + '"' + (S.sub === k ? " data-anchor" : "") + '><span class="nm">' + SUB_NAME[k] + '</span><span class="v">' + esc(subValue(k)) + "</span>" + GT + "</div>").join("");
    return '<div class="rp rs ft" data-panel="main" data-lv="1" role="menu" aria-label="Voice">' + rows + "</div>" + subPanel(vm);
  }
  function subPanel(vm) {
    const id = S.sub;
    const it = (attr, val, label, on, more = "") => '<div class="tab it' + (on ? " is-on" : "") + '" role="menuitem" ' + attr + '="' + esc(val) + '"><span class="nm">' + esc(label) + "</span>" + more + (on ? '<span class="ck" aria-hidden="true">&#10003;</span>' : "") + "</div>";
    if (id === "voice") return '<div class="rp sub ft" data-panel="voice" data-lv="2"><div class="hd">Voice model</div>' + L.VOICE_MODELS.map((m) => it("data-vmodel", m.id, m.name, m.id === vm.id)).join("") +
      '<div class="hd">Voice</div><div class="vl" data-keep="vl" data-fit>' + L.VOICES.map((v) => it("data-voice", L.voiceId(v), v, L.voiceId(v) === S.settings.voice, '<button type="button" class="play" data-play="' + esc(L.voiceId(v)) + '" aria-label="Play a sample of ' + esc(v) + '">&#9654;</button>')).join("") + "</div></div>";
    if (id === "speed") return '<div class="rp sub fbox slider" data-panel="speed" data-lv="2" data-dy="-6">Speaking speed: ' + L.clampSpeed(S.settings.speed).toFixed(1) + '&times;<input type="range" min="0.7" max="1.5" step="0.1" value="' + L.clampSpeed(S.settings.speed) + '" data-speed aria-label="Speaking speed"><div class="row"><span>0.7&times;</span><span>1.5&times;</span></div></div>';
    if (id === "volume") return '<div class="rp sub fbox slider" data-panel="volume" data-lv="2" data-dy="-6">Volume: ' + L.clampVolume(S.settings.volume) + '%<input type="range" min="0" max="100" step="1" value="' + L.clampVolume(S.settings.volume) + '" data-volume aria-label="Voice volume"><div class="row"><span>0</span><span>100%</span></div></div>';
    return "";
  }
  function drawRail(vm) {
    vm = vm || L.VOICE_MODELS.find((m) => m.id === S.settings.voiceModel) || L.VOICE_MODELS[0];
    // (A redraw keeps where a row was scrolled to and the field being typed in: data-keep.)
    const kept = {}, fo = document.activeElement && document.activeElement.closest && document.activeElement.closest("#rail [data-keep]");
    for (const el of $("rail").querySelectorAll("[data-keep]")) kept[el.dataset.keep] = [el.scrollLeft, el.scrollTop];
    const focus = fo ? { k: fo.dataset.keep, a: fo.selectionStart, b: fo.selectionEnd } : null;
    $("rail").innerHTML = '<div class="rc">' +
      railBtn("eye", S.hide ? EYE_OFF : EYE, S.hide ? "Show the controls" : "Hide the controls", false, " eye") +
      '<div class="sep"></div>' +
      railBtn("voice", VOICE_IC, "Voice") +
      // (SCREEN CONTROL, owner 2026-12-19: always in the menu; its panel holds the Screen control switch (on, the voice uses the
      //  screen itself instead of handing the job to the chat; off at each opening), the screen helper's Model, App access and
      //  the Mac's Permissions.)
      railBtn("screen", SCREEN, "Screen control") +
      (showUpd() ? railBtn("update", UPD_IC + "<i></i>", hasUpdate() ? "Update" : "What\u2019s new", false, " upd") : "") +
      // (IN THE NEW LAYOUT Settings and Profile are only in Coder's window, 2026-12-23: this menu is Screen control's own.)
      (S.place ? "" : '<div class="sep"></div>' + railBtn("settings", GEAR_IC, "Settings") + railBtn("profile", Panels.avatar(), "Profile", false, " prof")) +
      "</div>" + railPanel(vm);
    // (NO NAME LABEL OVER AN OPEN PANEL, owner 2026-12-20: the icons have no native title tooltip, which sat on the panel's
    //  tabs; a small label right of the menu names an icon only while no panel is open, since an open panel names itself.)
    $("rail").classList.toggle("open", !!$("rail").querySelector(".rp"));
    for (const el of $("rail").querySelectorAll("[data-keep]")) { const k = kept[el.dataset.keep]; if (k) { el.scrollLeft = k[0]; el.scrollTop = k[1]; } }
    if (focus) { const el = $("rail").querySelector('[data-keep="' + focus.k + '"]'); if (el) { el.focus(); try { if (focus.a != null) el.setSelectionRange(focus.a, focus.b); } catch (e) { /* not a text field */ } } }
    fitPanel();
    // (The voice list just opened: the chosen voice is scrolled into view, owner 2026-12-20; Settings' language list the same.)
    for (const [k, sel] of [["vl", ".is-on"], ["ll", '[aria-checked="true"]']]) {
      const vl = !kept[k] && $("rail").querySelector('[data-keep="' + k + '"]'), on = vl && vl.querySelector(sel);
      if (on) { const t = on.offsetTop - vl.offsetTop; if (t < vl.scrollTop || t + on.offsetHeight > vl.scrollTop + vl.clientHeight) vl.scrollTop = Math.max(0, Math.round(t - (vl.clientHeight - on.offsetHeight) / 2)); }
    }
  }
  /** The microphone and the Transcript: round buttons at the bottom, left of the wave (the microphone next to it). They stay put. */
  function drawLeft() {
    const mic = S.muted ? "Unmute the microphone" : "Mute the microphone";
    $("left").innerHTML =
      '<button type="button" class="pill icon' + (S.transcript ? " is-white" : "") + '" data-transcript data-tip="Transcript" aria-label="Transcript" aria-pressed="' + !!S.transcript + '">' + TX_IC + "</button>" +
      '<button type="button" class="pill icon' + (S.muted ? " off" : "") + '" data-mute data-tip="' + mic + '" aria-label="' + mic + '" aria-pressed="' + !!S.muted + '">' + (S.muted ? MIC_OFF : MIC) + "</button>";
  }
  // THE EYE, MOVED (owner, 2026-12-19): while everything is hidden the eye can be dragged anywhere; where it was left is kept on
  // this computer for next time. A press that doesn't move is a click (show everything again).
  const EYE_KEY = "gf-voice-eye";
  let eyePos = (() => { try { const v = JSON.parse(localStorage.getItem(EYE_KEY) || "null"); return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? v : null; } catch (e) { return null; } })();
  const clampEye = (x, y) => ({ x: Math.max(4, Math.min(window.innerWidth - 48, Math.round(x))), y: Math.max(4, Math.min(window.innerHeight - 48, Math.round(y))) });
  // (THE MENU WHERE THE EYE WAS LEFT, owner 2026-12-19: shown again, the column opens around the eye's place, kept on the
  //  screen; its panels open to the side with room, and are moved up or down to fit; the side shade follows it.)
  function placeEye() {
    const r = $("rail"); if (!r) return;
    document.body.classList.remove("rail-l", "rail-r");
    // (CLEAR OF CODER'S WINDOW, owner-approved fix 2026-12-20: shown, the column never sits under Coder's window; it is moved the
    //  least distance to a clear place, left of it, above or below it. Not while it is being dragged: once it is let go.)
    const rc0 = r.querySelector(".rc"), cr = !S.hide && !(eyeDrag && eyeMoved) && rc0 ? coderRect() : null;
    if (!eyePos) {
      r.style.left = ""; r.style.top = ""; r.style.transform = ""; r.style.transition = "";
      const at = cr && CWL.clearPlace({ x: 24, y: Math.round((window.innerHeight - rc0.offsetHeight) / 2), width: rc0.offsetWidth, height: rc0.offsetHeight }, cr, { width: window.innerWidth, height: window.innerHeight });
      if (!at) { document.body.classList.add("rail-l"); fitPanel(); return; }
      r.style.transition = "opacity .35s ease"; r.style.left = at.x + "px"; r.style.top = at.y + "px"; r.style.transform = "none";
      const mid0 = at.x + 24;
      document.body.classList.add(mid0 > window.innerWidth * 0.75 ? "rail-r" : "rail-l");
      fitPanel(); return;
    }
    const c = clampEye(eyePos.x, eyePos.y);
    let x = c.x, y = c.y;
    if (!S.hide) {
      // The eye keeps its place: the column is set so its eye lands where the eye was, then kept on the screen. (Layout
      // offsets, which the slide-in animation doesn't change.)
      const rc = r.querySelector(".rc"), eye = r.querySelector('[data-rail="eye"]');
      x = Math.max(4, Math.min(window.innerWidth - rc.offsetWidth - 4, c.x - eye.offsetLeft));
      y = Math.max(4, Math.min(window.innerHeight - rc.offsetHeight - 4, c.y - eye.offsetTop));
      const at = cr && CWL.clearPlace({ x, y, width: rc.offsetWidth, height: rc.offsetHeight }, cr, { width: window.innerWidth, height: window.innerHeight });
      if (at) { x = at.x; y = at.y; }
    }
    r.style.transition = "opacity .35s ease"; // (placed by hand: no slide)
    r.style.left = Math.round(x) + "px"; r.style.top = Math.round(y) + "px"; r.style.transform = "none";
    const mid = x + 24;
    if (mid < window.innerWidth * 0.25) document.body.classList.add("rail-l");
    else if (mid > window.innerWidth * 0.75) document.body.classList.add("rail-r");
    fitPanel();
  }
  /** The open panel: to the right of the menu, or to its left when there isn't room; each deeper column or box beside the
   *  one before, level with its open tab (data-anchor; data-dy moves it up), on the same side (or the other when there's no
   *  room), moved up or down to stay on the screen.
   *  EVERY PANEL AND BOX FITS (owner-approved fix, 2026-12-20: the voice list ran down over the wave and the two-factor box off
   *  the bottom): each ends at least 12px above the bottom controls (the wave, the microphone and the Transcript) and 8px
   *  below the window's top, wherever the menu was dragged. A list marked data-fit (the voices) is made shorter first and
   *  scrolls; then the panel is moved up; if the window is too short even then, the panel scrolls inside itself. */
  const FIT_TOP = 8, FIT_GAP = 12, FIT_MIN_LIST = 88, FIT_FLIP = 60;
  /** A box (voice-view points) that is less than FIT_GAP from Coder's window `c`. */
  const hitsCoder = (b, c) => b.x < c.x + c.width + FIT_GAP && c.x - FIT_GAP < b.x + b.width && b.y < c.y + c.height + FIT_GAP && c.y - FIT_GAP < b.y + b.height;
  /** Where panels must end: the top of the bottom controls less the gap (their places without the slide-in animation). */
  function fitFloor() {
    const H = window.innerHeight, st = $("stage");
    if (!st || document.body.classList.contains("hid")) return H - FIT_TOP;
    const shift = st.getBoundingClientRect().top - st.offsetTop;
    let top = H;
    for (const id of ["wave", "left", "right"]) { const e = $(id); if (!e) continue; const b = e.getBoundingClientRect(); if (b.height) top = Math.min(top, b.top - shift); }
    return Math.min(H - FIT_TOP, Math.round(top) - FIT_GAP);
  }
  function fitPanel() {
    const r = $("rail"); if (!r) return;
    const ps = [...r.querySelectorAll(".rp[data-lv]")].sort((a, b) => Number(a.dataset.lv) - Number(b.dataset.lv));
    if (!ps.length) return;
    const rr = r.getBoundingClientRect(), W = window.innerWidth, floor = fitFloor(), room = Math.max(60, floor - FIT_TOP), cr = S.hide ? null : coderRect();
    let prev = null, left = false;
    for (const p of ps) {
      p.classList.remove("flip", "fitscroll"); p.style.left = "0px"; p.style.top = "0px"; p.style.right = "auto"; p.style.maxHeight = "";
      const list = p.querySelector("[data-fit]"); if (list) list.style.maxHeight = "";
      const w = p.offsetWidth, lv = Number(p.dataset.lv);
      let h = p.offsetHeight;
      const base = lv === 1 || !prev ? (r.querySelector(".rc") || r).getBoundingClientRect() : prev.getBoundingClientRect();
      const icon = lv === 1 ? r.querySelector('.rc [data-rail="' + (S.pin || S.hov) + '"]') : null;
      const anchor = lv === 1 ? icon : prev && (prev.querySelector("[data-anchor]") || prev);
      const roomR = base.right + 10 + w <= W - 4, roomL = base.left - 10 - w >= 4;
      left = lv === 1 || !prev ? !roomR && roomL : left ? roomL || !roomR : !roomR && roomL;
      if (left) p.classList.add("flip");
      const x = Math.max(4, Math.min(W - 4 - w, left ? base.left - 10 - w : base.right + 10));
      const at = (anchor ? anchor.getBoundingClientRect().top : base.top) + (Number(p.dataset.dy) || 0);
      // The list first: shorter, so the panel can stay level with its tab, but never below about two rows.
      // (A box marked data-up, What's new's, is moved up first: its list is made shorter only when it can't fit at all.)
      const over = p.hasAttribute("data-up") ? h - room : Math.max(FIT_TOP, at) + h - floor;
      if (list && over > 0) {
        const cut = Math.min(list.offsetHeight - FIT_MIN_LIST, over);
        if (cut > 0) { list.style.maxHeight = (list.offsetHeight - cut) + "px"; h = p.offsetHeight; }
      }
      if (h > room) { p.style.maxHeight = room + "px"; p.classList.add("fitscroll"); h = room; }
      let y = Math.max(FIT_TOP, Math.min(floor - h, at)), px = x;
      // (Clear of Coder's window, owner-approved fix 2026-12-20: on the rail's other side, or moved up or down, whichever moves
      //  it least (a flip counts as FIT_FLIP); nowhere clear, it stays where it was.)
      if (cr && hitsCoder({ x: px, y, width: w, height: h }, cr)) {
        const ox = Math.max(4, Math.min(W - 4 - w, left ? base.right + 10 : base.left - 10 - w)), other = left ? base.right + 10 + w <= W - 4 : base.left - 10 - w >= 4;
        let best = null;
        for (const [cx, flip] of [[px, false], ...(other ? [[ox, true]] : [])]) {
          for (const y0 of [y, cr.y - FIT_GAP - h, cr.y + cr.height + FIT_GAP]) {
            const cy = Math.max(FIT_TOP, Math.min(floor - h, y0));
            if (hitsCoder({ x: cx, y: cy, width: w, height: h }, cr)) continue;
            const d = Math.abs(cy - y) + (flip ? FIT_FLIP : 0);
            if (!best || d < best.d) best = { x: cx, y: cy, flip, d };
          }
        }
        if (best) { px = best.x; y = best.y; if (best.flip) { left = !left; p.classList.toggle("flip", left); } }
      }
      p.style.left = Math.round(px - rr.left) + "px"; p.style.top = Math.round(y - rr.top) + "px";
      prev = p;
    }
  }
  // (A picture that finishes loading inside a panel (the QR code, a photo) can change its size: placed again.)
  if ($("rail")) $("rail").addEventListener("load", () => fitPanel(), true);
  window.addEventListener("resize", () => placeEye());
  let eyeDrag = null, eyeMoved = false;
  // (The whole menu too, owner 2026-12-19: grab it by any icon or its bar and drag it anywhere, shown or hidden; the same
  //  rules at the edges. A press that doesn't move is a click. Only the chat's controls at the bottom stay put.)
  document.addEventListener("pointerdown", (e) => {
    const b = e.target && e.target.closest && e.target.closest("#rail .rc");
    if (!b || e.button !== 0) return;
    const rr = $("rail").getBoundingClientRect(), eye = $("rail").querySelector('[data-rail="eye"]');
    eyeDrag = { dx: e.clientX - rr.left, dy: e.clientY - rr.top, ex: eye.offsetLeft, ey: eye.offsetTop, sx: e.clientX, sy: e.clientY, id: e.pointerId };
    eyeMoved = false;
  });
  document.addEventListener("pointermove", (e) => {
    if (!eyeDrag || e.pointerId !== eyeDrag.id) return;
    if (!eyeMoved && Math.hypot(e.clientX - eyeDrag.sx, e.clientY - eyeDrag.sy) < 4) return;
    if (!eyeMoved) { try { $("rail").querySelector(".rc").setPointerCapture(e.pointerId); } catch (er) { /* fine */ } if (S.hov) { S.hov = ""; S.sub = ""; drawRail(); } }
    eyeMoved = true; document.body.classList.add("dragging");
    const rc = $("rail").querySelector(".rc");
    const x = Math.max(4, Math.min(window.innerWidth - rc.offsetWidth - 4, e.clientX - eyeDrag.dx)), y = Math.max(4, Math.min(window.innerHeight - rc.offsetHeight - 4, e.clientY - eyeDrag.dy));
    eyePos = { x: Math.round(x + eyeDrag.ex), y: Math.round(y + eyeDrag.ey) }; placeEye();
  });
  const eyeUp = (e) => {
    if (!eyeDrag || (e && e.pointerId !== eyeDrag.id)) return;
    eyeDrag = null; document.body.classList.remove("dragging");
    if (eyeMoved && eyePos) { try { localStorage.setItem(EYE_KEY, JSON.stringify(eyePos)); } catch (er) { /* not kept */ } }
    if (eyeMoved) placeEye(); // (let go: clear of Coder's window now)
  };
  document.addEventListener("pointerup", eyeUp);
  document.addEventListener("pointercancel", eyeUp);
  // CODER IN THE VOICE VIEW (owner, 2026-12-19; coder-window.js): while Coder's window shows, the shading leaves a hole where it
  // is; while it is hidden (–) or off (✕), its logo shows where the window was, glowing green or red. A click on the logo opens
  // Coder there; a drag moves the logo anywhere (a press without moving is a click), and Coder opens where it was left.
  const CWL = window.CoderWindow;
  let logoDrag = null, logoAt = null;
  function drawCoder() {
    const c = S.coder || {}, lg = $("clogo"); if (!lg) return;
    const r = c.state === "open" && c.rect;
    document.body.classList.toggle("chole", !!r);
    if (r) { const st = document.body.style; st.setProperty("--cx", r.x + "px"); st.setProperty("--cy", r.y + "px"); st.setProperty("--cw", r.width + "px"); st.setProperty("--ch", r.height + "px"); }
    // (Coder's window over the top-right corner, maximized say: the ✕ that quits moves down below Coder's bar, so Coder's own ✕
    //  is never under it.)
    const q = $("quit");
    if (q) q.style.top = r && r.x + r.width > window.innerWidth - 60 && r.y < 60 ? Math.round(r.y + CWL.BAR_H + 12) + "px" : "";
    const v = CWL.logoView(c.state);
    lg.hidden = !v.show || !c.logo;
    lg.classList.toggle("green", v.glow === "green"); lg.classList.toggle("red", v.glow === "red");
    lg.setAttribute("aria-label", c.state === "off" ? "Open Coder (it's off)" : "Open Coder");
    if (!lg.hidden && !logoDrag) { logoAt = CWL.clampLogo(c.logo, window.innerWidth, window.innerHeight); lg.style.left = logoAt.x + "px"; lg.style.top = logoAt.y + "px"; }
    clearCoder();
    // (The menu and its panels: clear of Coder's window wherever it now is, owner-approved fix 2026-12-20.)
    placeEye();
  }
  // THE MIDDLE KEPT CLEAR OF CODER'S WINDOW (owner-approved fix, 2026-12-20): Coder's window is a separate window above the voice
  // view, so whatever of the view's middle lies under it can't be read (the transcript's right side, the person's lines). While
  // it shows, the transcript moves left (then narrow, and wrap) to end before it; "Talking in", its menu and the
  // needs-you line move left of it when it sits on them (placeTop). Coder hidden (–) or off (✕): everything back in its place.
  const coderRect = () => { const c = S.coder || {}; return c.state === "open" && c.rect && c.rect.width > 0 && c.rect.height > 0 ? c.rect : null; };
  function clearCoder() {
    const r = coderRect();
    for (const id of ["tx"]) {
      const el = $(id); if (!el) continue;
      el.style.left = ""; el.style.width = ""; el.style.maxWidth = "";
      if (!r || el.hidden || getComputedStyle(el).display === "none") continue;
      const b = el.getBoundingClientRect();
      const fit = CWL.clearOf({ x: b.left, y: b.top, width: b.width, height: b.height }, r, window.innerWidth);
      if (!fit) continue;
      el.style.left = Math.round(fit.left + fit.width / 2) + "px"; // (still centred on its own middle: translateX(-50%))
      el.style.maxWidth = fit.width + "px";
      if (id === "tx") el.style.width = fit.width + "px";
    }
    placeTop();
  }
  document.addEventListener("pointerdown", (e) => {
    const lg = e.target && e.target.closest && e.target.closest("#clogo");
    if (!lg || e.button !== 0 || !logoAt) return;
    logoDrag = { sx: e.clientX, sy: e.clientY, x0: logoAt.x, y0: logoAt.y, id: e.pointerId, moved: false };
    try { lg.setPointerCapture(e.pointerId); } catch (er) { /* fine */ }
  });
  document.addEventListener("pointermove", (e) => {
    if (!logoDrag || e.pointerId !== logoDrag.id) return;
    if (!logoDrag.moved && CWL.isClick({ x: logoDrag.sx, y: logoDrag.sy }, { x: e.clientX, y: e.clientY })) return;
    logoDrag.moved = true; document.body.classList.add("dragging-logo");
    logoAt = CWL.clampLogo({ x: logoDrag.x0 + e.clientX - logoDrag.sx, y: logoDrag.y0 + e.clientY - logoDrag.sy }, window.innerWidth, window.innerHeight);
    const lg = $("clogo"); lg.style.left = logoAt.x + "px"; lg.style.top = logoAt.y + "px";
  });
  const logoUp = (e) => {
    if (!logoDrag || (e && e.pointerId !== logoDrag.id)) return;
    const d = logoDrag; logoDrag = null; document.body.classList.remove("dragging-logo");
    if (e.type === "pointercancel") return;
    if (d.moved) { S.coder = { ...S.coder, logo: logoAt }; if (app) app.coderLogo(logoAt); return; }
    if (app) app.coderOpen(logoAt);
  };
  document.addEventListener("pointerup", logoUp);
  document.addEventListener("pointercancel", logoUp);
  window.addEventListener("resize", () => drawCoder());
  /** "Talking in", its menu and the needs-you line: above the chat's own controls, at the bottom right. */
  function placeTop() {
    placePop();
    const r = $("right") && $("right").getBoundingClientRect();
    if (!r || !r.width) return;
    const right = Math.max(8, Math.round(window.innerWidth - r.right)) + "px";
    for (const id of ["cp", "cm", "al"]) { const el = $(id); if (el) el.style.right = right; }
    const cr = coderRect();
    if (!cr) return;
    for (const id of ["cp", "cm", "al"]) {
      const el = $(id); if (!el || el.hidden) continue;
      const b = el.getBoundingClientRect(); if (!b.width) continue;
      const meets = b.top < cr.y + cr.height && cr.y < b.bottom && b.left < cr.x + cr.width && cr.x - CWL.CLEAR_GAP < b.right;
      if (!meets || cr.x + cr.width / 2 < b.left + b.width / 2) continue;
      const to = window.innerWidth - (cr.x - CWL.CLEAR_GAP);
      if (window.innerWidth - to - b.width >= 8) el.style.right = Math.round(to) + "px";
    }
  }
  // THE BOTTOM CHIPS' MENUS IN FULL VIEW (owner-approved fix, 2026-12-20): the model, effort and mode menus open upward from
  // their chip; at Coder's default place their top went under Coder's window, and "Talking in" sat on top of them (covering
  // "Extra high" and "Auto"). Now an open menu draws above every voice-view control (voice.html, body.popup .stage), stays above
  // its own chip, on screen, and clear of Coder's window: moved left of it, or wherever there's room (clearPlace).
  function placePop() {
    const pop = document.querySelector("#stage .pop");
    document.body.classList.toggle("popup", !!pop);
    if (!pop) return;
    pop.style.left = ""; pop.style.top = ""; pop.style.bottom = ""; pop.style.maxHeight = "";
    const b = pop.getBoundingClientRect(), chip = pop.parentElement && pop.parentElement.getBoundingClientRect();
    if (!b.width) return;
    const W = window.innerWidth, m = 8, floor = chip && chip.height ? chip.top - 6 : window.innerHeight - m;
    const view = { width: W, height: window.innerHeight, top: m, bottom: floor };
    const box = { x: b.left, y: b.top, width: b.width, height: b.height };
    const cr = S.hide ? null : coderRect();
    let at = cr && CWL.clearPlace(box, cr, view, { margin: m });
    if (!at) at = { x: Math.max(m, Math.min(W - m - b.width, b.left)), y: Math.max(m, Math.min(floor - b.height, b.top)) };
    if (Math.round(at.x) === Math.round(b.left) && Math.round(at.y) === Math.round(b.top)) return;
    const o = pop.offsetParent ? pop.offsetParent.getBoundingClientRect() : { left: 0, top: 0 };
    pop.style.bottom = "auto";
    pop.style.left = Math.round(at.x - o.left) + "px";
    pop.style.top = Math.round(at.y - o.top) + "px";
  }
  window.addEventListener("resize", placeTop);
  let railLeave = null;
  document.addEventListener("mouseover", (e) => {
    const b = e.target && e.target.closest && e.target.closest("[data-rail]");
    const inRail = e.target && e.target.closest && e.target.closest("#rail");
    if (inRail) { clearTimeout(railLeave); railLeave = null; }
    if (eyeDrag && eyeMoved) return; // (no panels while the menu is being moved)
    if (b && RAIL_PANELS.has(b.dataset.rail) && S.hov !== b.dataset.rail && !S.pin) { S.hov = b.dataset.rail; S.sub = ""; S.sub2 = ""; S.picker = false; Panels.closed(); drawRail(); Panels.shown(S.hov); }
    else if (b && !RAIL_PANELS.has(b.dataset.rail) && (S.hov || S.sub) && !S.pin) { S.hov = ""; S.sub = ""; Panels.closed(); drawRail(); }
    // (A tab with › opens its own column or box beside it (data-sub, then data-sub2 a level deeper); a tab without one closes
    //  what was open beside it; moving into a column or box keeps them all: all of #rail is inside.)
    const row = e.target && e.target.closest && e.target.closest("#rail [data-sub]");
    if (row && (S.pin || S.hov) && S.sub !== row.dataset.sub) { S.sub = row.dataset.sub; S.sub2 = ""; S.picker = false; drawRail(); }
    const row2 = e.target && e.target.closest && e.target.closest("#rail [data-sub2]");
    if (row2 && (S.pin || S.hov) && S.sub2 !== row2.dataset.sub2) { S.sub2 = row2.dataset.sub2; S.picker = false; drawRail(); }
    if (!inRail && S.hov && !railLeave) railLeave = setTimeout(() => { railLeave = null; if (S.hov) { S.hov = ""; S.sub = ""; Panels.closed(); drawRail(); } }, 250);
  });
  function fitRight() {
    const r = $("right"); if (!r) return;
    r.classList.remove("narrow");
    if (!r.querySelector("[data-screen]")) return;
    if (r.getBoundingClientRect().right > window.innerWidth - 8) r.classList.add("narrow");
  }
  window.addEventListener("resize", fitRight);
  /** The Screen control line while its switch is on; none in the new layout, whose instructions are the place's own. */
  const withLine = (t) => (S.place ? String(t || "") : L.screenInstructions(t, S.screen));
  /** Instructions as sent, with the Screen control line while it is on. */
  function withScreen(ev) {
    if (ev && ev.type === "session.update" && ev.session && typeof ev.session.instructions === "string") {
      S.instr = ev.session.instructions;
      return { ...ev, session: { ...ev.session, instructions: withLine(S.instr) } };
    }
    return ev;
  }
  const wrap = (id, inner) => '<div style="position:relative">' + inner + popFor(id) + "</div>";
  const shortModel = (name) => String(name || "Grok").split(/\s+/)[0];
  // THE NEW LAYOUT (2026-12-22, on since 2026-12-23; one-view.js, voice-places.js): this view is one of three places, Screen control.
  // The three squares at the top, no Coder window or logo, no chats; at the bottom right the screen helper's own model and
  // effort; being here is what turns screen control on, so its panel has no switch. `S.place` is "" in today's app.
  /** The screen helper's two pills and their menus. */
  function helperPills() {
    const h = Panels.helper(), m = h.models.find((x) => x.id === h.model) || h.models[0] || { name: "Grok 4.7", efforts: [] };
    const it = (attr, val, label, on) => '<div class="it' + (on ? " is-on" : "") + '" role="menuitemradio" aria-checked="' + on + '" ' + attr + '="' + esc(val) + '">' + esc(label) + "</div>";
    const pop = (id, inner) => (S.menu === id ? '<div class="pop" role="menu" aria-label="' + (id === "hmodel" ? "Model" : "Effort") + '">' + inner + "</div>" : "");
    const cell = (id, label, name, inner) => '<div style="position:relative">' + pill(id, esc(label) + " " + CH).replace("<button ", '<button aria-label="' + name + ": " + esc(label) + '" ') + pop(id, inner) + "</div>";
    return cell("hmodel", m.name, "Model", h.models.map((x) => it("data-shmodel", x.id, x.name, x.id === h.model)).join("")) +
      cell("heffort", EFFORT_NAME[h.effort] || "Medium", "Effort", (m.efforts || []).map((e) => (typeof e === "string" ? e : e.id)).map((e) => it("data-sheffort", e, EFFORT_NAME[e] || e, e === h.effort)).join(""));
  }
  function drawPlaces() {
    const el = $("places"), one = S.place && S.one; if (!el) return;
    el.hidden = !one;
    if (!one) return;
    const h = window.VoicePlaces.html(one.now);
    if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; }
    el.style.setProperty("--plc-w", (one.at.w || 60) + "px"); el.style.left = one.at.x + "px"; el.style.top = one.at.y + "px"; el.style.transform = one.at.k === 1 ? "" : "scale(" + one.at.k + ")";
    $("quit").setAttribute("aria-label", signedIn() ? "Back to Coder" : "Quit Go Farther");
  }
  function drawControls() {
    if (S.place) {
      drawRail(); drawLeft();
      $("right").innerHTML = helperPills();
      document.body.classList.toggle("tr", !!S.transcript);
      document.body.classList.toggle("hid", !!S.hide);
      for (const id of ["cp", "cm", "al"]) { $(id).innerHTML = ""; $(id).hidden = true; }
      placeEye(); drawCoder(); drawPlaces();
      $("note").textContent = S.note || "";
      return;
    }
    const vm = L.VOICE_MODELS.find((m) => m.id === S.settings.voiceModel) || L.VOICE_MODELS[0];
    drawRail(vm);
    drawLeft();
    const m = S.pick.models.find((x) => x.id === S.pick.model) || S.pick.models[0] || {};
    $("right").innerHTML =
      wrap("model", pill("model", esc(shortModel(m.name)) + " " + CH)) +
      wrap("effort", pill("effort", esc(EFFORT_NAME[S.pick.effort] || "Medium") + " " + CH)) +
      wrap("mode", pill("mode", esc(MODE_NAME[S.pick.mode] || "Manual") + " " + CH));
    document.body.classList.toggle("tr", !!S.transcript);
    document.body.classList.toggle("hid", !!S.hide);
    placeEye();
    drawCoder();
    $("note").textContent = S.note || "";
    drawPicker();
  }
  // THE CHAT PICKER (owner-approved mockup, 2026-12-17): "Talking in <chat> ▾" above the wave, its menu, the needs-you line.
  const kbd = (k) => (S.mac ? "&#8984;" : "Ctrl+") + esc(k);
  function drawPicker() {
    if (S.place) return; // (the new layout: no chats here)
    $("cp").innerHTML = '<button type="button" class="pill cpill" data-picker aria-haspopup="menu" aria-expanded="' + (S.menu === "chats") + '"><span class="dim">Talking in</span> <span class="ct">' + esc(L.pillTitle(S.target)) + "</span> " + CH + "</button>";
    const rows = L.pickerRows(S.chats, S.target.chat);
    $("cm").innerHTML = S.menu !== "chats" ? "" : rows.map((r, i) =>
      (i === 1 ? '<hr><div class="hd">Recent</div>' : "") +
      '<div class="row' + (r.on && r.chat ? " on" : "") + '" role="menuitemradio" aria-checked="' + r.on + '" data-switch="' + esc(r.chat) + '">' +
        (r.on && r.chat ? '<span class="ck">&#10003;</span>' : "") + '<span class="t">' + esc(r.title) + "</span>" + (r.state ? '<span class="st">' + esc(r.state) + "</span>" : "") + '<span class="k">' + kbd(r.key) + "</span></div>").join("");
    $("cm").hidden = S.menu !== "chats";
    document.body.classList.toggle("picking", S.menu === "chats");
    const a = S.alert && S.alert.chat !== S.target.chat ? L.alertLine(S.alert, S.mac) : null;
    $("al").innerHTML = a ? '<i aria-hidden="true"></i>' + esc(a.text) + '<button type="button" class="go" data-switch="' + esc(S.alert.chat) + '">' + esc(a.go) + "</button>" : "";
    $("al").hidden = !a;
    placeTop();
  }
  function drawTranscript() {
    const box = $("tx");
    if (!S.transcript) { box.innerHTML = ""; return; }
    const lines = L.transcriptLines(S.history, S.settings.voice);
    box.innerHTML = lines.length
      ? lines.map((l) => '<div class="ln' + (l.side === "me" ? " me" : "") + '"><small>' + esc(l.name) + "</small>" + esc(l.text) + "</div>").join("")
      : '<div class="none">Nothing said yet.</div>';
    clearCoder();
    box.scrollTop = box.scrollHeight;
  }
  let saveTimer = null;
  function remember(who, text, item) {
    // (The voice's own words are kept as plain text, no code marks: L.plainSpeech, owner 2026-12-17.)
    const said = who === "ai" ? L.plainSpeech(text) : String(text || "");
    if (!said.trim()) return; // (a reply that was only a stray marker)
    S.history.push({ who, text: said, at: Date.now(), chat: S.target.chat, ...(item ? { item: String(item) } : {}) });
    if (S.history.length > L.TRANSCRIPT_MAX) S.history = S.history.slice(-L.TRANSCRIPT_MAX);
    if (who !== "tool") drawTranscript();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { if (app) app.saveHistory(S.history, S.place).catch(() => {}); }, 800);
  }
  // NO CARDS ON SCREEN (owner, 2026-12-17: "in voice mode is voice, no need to show cards"): a chat's approval is asked out
  // loud, in the voice's own short words, and answered by voice: yes (once), no, or no with what to do instead. The chat's
  // own card stays in the app and is answered there too.
  // The wave: 64 bars, moved by the voice being heard (the person's) or played (the AI's), breathing slowly when idle.
  const bars = [];
  function makeWave() { const w = $("wave"); w.innerHTML = ""; for (let i = 0; i < L.BARS; i++) { const b = document.createElement("i"); b.style.opacity = L.barOpacity(i); w.appendChild(b); bars.push(b); } }
  let lastHeights = null;
  function drawWave(t) {
    const lv = S.muted ? S.aiLevel : Math.max(S.level, S.aiLevel);
    const h = L.waveBars({ t, level: lv, flat: S.muted && S.aiLevel < 0.01 });
    for (let i = 0; i < bars.length; i++) if (!lastHeights || lastHeights[i] !== h[i]) bars[i].style.height = h[i] + "px";
    lastHeights = h;
  }
  function frame(t) { if (S.open && !S.still) { S.aiLevel = outLevel(); drawWave(t); } requestAnimationFrame(frame); }

  // CODER'S VOICE (the new layout): this window never shows, so what would be drawn goes to the message box, 12 times a second.
  let liveWas = "";
  setInterval(() => {
    if (!S.open || S.place !== "coder" || !app || !app.live) { liveWas = ""; return; }
    S.aiLevel = outLevel();
    const lv = S.muted ? S.aiLevel : Math.max(S.level, S.aiLevel);
    const word = playing() ? "Speaking" : S.aiBusy || S.calls > 0 ? "Thinking" : S.muted ? "Muted" : "Listening";
    const last = [...S.history].reverse().find((h) => (h.who === "ai" || h.who === "person") && h.at >= S.openedAt);
    const v = { word, muted: !!S.muted, bars: L.waveBars({ t: Date.now() % 1e7, level: lv, flat: S.muted && S.aiLevel < 0.01 }).map(Math.round), who: last ? last.who : "", text: last ? String(last.text).slice(0, 600) : "", note: S.note || "" };
    const k = JSON.stringify(v); if (k !== liveWas) { liveWas = k; app.live(v); }
  }, 80);

  // ── THE MICROPHONE AND THE SPEAKER ──
  const A = { ctx: null, stream: null, node: null, gain: null, an: null, nextAt: 0, sources: new Set(), vad: L.makeVad(), pre: L.makePreroll(), head: L.makePlayhead() };
  // (The audio clock, less the time the sound takes to reach the speakers: what has really been heard by now.)
  const clock = () => (A.ctx ? A.ctx.currentTime - (Number(A.ctx.outputLatency) || 0) : 0);
  async function startAudio() {
    if (A.ctx) return;
    const ctx = A.ctx = new AudioContext({ sampleRate: L.SAMPLE_RATE });
    A.gain = A.ctx.createGain(); A.gain.gain.value = L.clampVolume(S.settings.volume) / 100;
    A.an = A.ctx.createAnalyser(); A.an.fftSize = 512;
    A.gain.connect(A.an); A.an.connect(A.ctx.destination);
    // (Closed while the microphone was being asked for: what came is stopped, never left live. Audit 2026-12-18.)
    const stale = () => !S.open || A.ctx !== ctx; // (closing() stops the audio and clears A.ctx)
    try {
      // (The browser's echo cancelling and noise suppression: the AI's voice from the speakers isn't taken for the person.)
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (stale()) { try { stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* gone */ } return; }
      A.stream = stream;
      await A.ctx.audioWorklet.addModule("voice-worklet.js");
      if (stale()) return;
      tapMic();
      S.mic = "allowed"; // (for the Permissions tab)
    } catch (e) { if (!stale()) { S.mic = "blocked"; say("The microphone isn't available. Check that Go Farther may use it."); } }
  }
  /** The microphone in use, listened to; unplugged, another one takes its place (2026-12-26: it went on listening to nothing). */
  function tapMic() {
    if (A.node) { A.node.port.onmessage = null; A.node.disconnect(); }
    A.node = new AudioWorkletNode(A.ctx, "voice-tap");
    A.node.port.onmessage = (e) => onMic(e.data);
    A.ctx.createMediaStreamSource(A.stream).connect(A.node);
    for (const t of A.stream.getAudioTracks()) t.onended = nextMic;
    setMuted(S.muted);
  }
  const MIC_GONE = "The microphone was disconnected. Connect one to go on.";
  const micLive = () => !!A.stream && A.stream.getAudioTracks().some((t) => t.readyState === "live");
  async function nextMic() {
    const ctx = A.ctx;
    if (!S.open || !ctx || !A.stream || A.swapping || micLive()) return;
    A.swapping = true; A.vad.reset(); S.level = 0;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (!S.open || A.ctx !== ctx) { stream.getTracks().forEach((t) => t.stop()); return; }
      A.stream = stream; tapMic(); if (S.note === MIC_GONE) say("");
    } catch (e) { if (S.open && A.ctx === ctx) say(MIC_GONE); } finally { A.swapping = false; }
  }
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", nextMic);
  function stopAudio() {
    stopPlayback();
    try { if (A.stream) A.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); } catch (e) { /* gone */ }
    try { if (A.ctx) A.ctx.close(); } catch (e) { /* gone */ }
    A.ctx = null; A.stream = null; A.node = null; A.gain = null; A.an = null; A.vad.reset(); A.pre.take(); S.level = 0;
  }
  function setMuted(on) {
    // (Muted in the middle of a sentence: a second of silence goes after it, so what was said is answered, as with a Mate.)
    if (on && !S.muted && W.ready && !W.down && (S.inSpeech || A.vad.talking())) for (let i = 0; i < 10; i++) W.send({ type: "input_audio_buffer.append", audio: b64(new Uint8Array(L.SAMPLE_RATE / 5)) });
    S.muted = !!on;
    try { if (A.stream) A.stream.getAudioTracks().forEach((t) => { t.enabled = !S.muted; }); } catch (e) { /* gone */ }
    if (S.muted) { P.stop(); S.level = 0; A.vad.reset(); A.pre.take(); }
  }
  function b64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
  function onMic(f32) {
    if (!S.open || S.muted) return;
    const now = Date.now();
    S.level = L.rms(f32);
    A.vad.feed(S.level, now);
    const chunk = b64(L.floatToPcm16(f32));
    // (While the line is down the microphone sends nothing to the network.)
    if (W.ready && !W.down) W.send({ type: "input_audio_buffer.append", audio: chunk });
    else A.pre.push(chunk, now, W.connecting || W.ws ? 8000 : undefined);
  }
  function play(base64, item) {
    if (!A.ctx) return;
    const f = L.pcm16ToFloat(unb64(base64));
    if (!f.length) return;
    const buf = A.ctx.createBuffer(1, f.length, L.SAMPLE_RATE);
    buf.copyToChannel(f, 0);
    const s = A.ctx.createBufferSource();
    s.buffer = buf; s.connect(A.gain);
    const at = Math.max(A.ctx.currentTime + 0.02, A.nextAt);
    s.start(at); A.nextAt = at + buf.duration;
    A.head.add(item, at, buf.duration);
    A.sources.add(s); s.onended = () => A.sources.delete(s);
  }
  function stopPlayback() { for (const s of A.sources) { try { s.stop(); } catch (e) { /* ended */ } } A.sources.clear(); A.nextAt = 0; A.head.clear(); }
  const playing = () => !!A.ctx && A.nextAt > A.ctx.currentTime;
  const outData = new Uint8Array(256);
  function outLevel() {
    if (!A.an || !playing()) return 0;
    A.an.getByteTimeDomainData(outData);
    let s = 0; for (let i = 0; i < outData.length; i++) { const v = (outData[i] - 128) / 128; s += v * v; }
    return Math.sqrt(s / outData.length);
  }
  /** ▶: a voice's sample, at the volume set. */
  async function playSample(voice) { const r = app ? await app.sample(voice).catch(() => null) : null; if (!(await playClip(r))) say((r && r.error) || "The sample couldn't be played."); }
  async function playClip(r) {
    if (!r || !r.audio) return false;
    try { const a = new Audio("data:" + (r.type || "audio/mpeg") + ";base64," + r.audio); a.volume = L.clampVolume(S.settings.volume) / 100; await a.play(); return true; } catch (e) { return false; }
  }

  // ── THE LINE TO THE VOICE MODEL ──
  /** The voice's tools that set Coder working on the picked chat. */
  const BUSY_TOOLS = new Set(["send_to_chat", "start_chat", "answer_approval", "approve_plan"]);
  // (down, tries, retryAt, retrying: the line dropped mid-call and the app is getting it back; goDown, the 200 ms tick.)
  const W = { ws: null, ready: false, connecting: false, line: L.makeLine({ alwaysConnected: false }), down: false, tries: 0, retryAt: 0, retrying: false, fails: 0, holdUntil: 0 };
  W.send = (m) => { try { if (W.ws && W.ws.readyState === 1) W.ws.send(JSON.stringify(m)); } catch (e) { /* closed */ } };
  // (Our own response.create, counted, so an answer nobody asked for is known (NO NUDGES: such an answer is cancelled). The
  //  only ones: a tool's output after the person's turn, and Coder's or the screen helper's report to retell.)
  W.ask = (m) => { S.asked++; if (m && m.type === "response.create") S.askAt = Date.now(); W.send(m); };
  // (A response.create not yet started: a report waits for it, 4 s at most. 2026-12-18.)
  const askHeld = () => !!S.askAt && Date.now() - S.askAt < 4000;
  // (SPOKEN PROGRESS: the clock of the short updates while Coder works on what the voice sent it.)
  const P = L.makeProgress();
  // NO NUDGES: an answer nobody asked for is cancelled at once (it was just created, so it is in progress) and never played.
  function cancelUnasked(rid) {
    S.idleHit = false;
    if (!rid) { S.dropAnon = true; W.send({ type: "response.cancel" }); return; }
    S.dropResp.add(rid); S.unasked.add(rid);
    if (S.unasked.size > 50) S.unasked.delete(S.unasked.values().next().value);
    W.send({ type: "response.cancel", response_id: rid });
  }
  /** How long a line has to open. */
  const OPEN_MS = 10_000;
  async function connect() {
    if (W.ws || W.connecting) return;
    // (Offline: no token and no line asked for; it says so and waits for the computer to be online. 2026-12-20.)
    if (!navigator.onLine) { goDown(); return; }
    W.connecting = true;
    const opening = S.openedAt;
    const resume = !!(S.conv && S.conv.id && Date.now() - S.conv.at < L.RESUME_MS);
    const t = app ? await app.token(S.history, resume).catch(() => null) : null;
    W.connecting = false;
    if (!S.open || S.openedAt !== opening) { W.line.dropped(); return; } // (closed, or closed and opened again, another place's voice maybe: this token's context isn't its)
    if (!t || !t.token) { W.holdUntil = Date.now() + L.retryDelay(W.fails++); W.line.lost(); say(!navigator.onLine ? L.NET_LOST : (t && t.error) || "Voice couldn't connect. Open Go Farther and sign in."); return; }
    // (RESUMPTION: within 30 minutes of the last talk, xAI's own copy of it goes on; the app's summary isn't needed.)
    // (The server's limit for one connection, maxSeconds: the line closes within it. 2026-12-18.)
    W.line.setMax(Number(t.maxSeconds) > 0 ? Number(t.maxSeconds) * 1000 : 0);
    const ws = new WebSocket(L.lineUrl(t.url, resume ? S.conv : null), ["xai-client-secret." + t.token]);
    W.ws = ws;
    // (A line that never opens is given up, as a dropped one: with somebody talking on, it was waited for without end.)
    setTimeout(() => { if (W.ws === ws && !W.ready) lineLost(); }, OPEN_MS);
    ws.onopen = () => {
      W.fails = 0; W.holdUntil = 0;
      W.heardBy = 0; W.probeBy = 0; W.wasTalking = false;
      // (Back after a drop: the app connected by itself, so the line's quiet time counts from now.)
      if (W.retrying) W.line.opened(Date.now());
      W.down = false; W.tries = 0; W.retryAt = 0; W.retrying = false;
      // (THE LOST QUESTION: asked about once, only if the person isn't already talking; if they are, they are just answered.)
      const lost = S.lostTurn; S.lostTurn = null;
      const news = S.reports.splice(0);
      // (The context comes with the token: the status board, memory notes, past talks, the talk so far kept short.)
      if (Array.isArray(t.terms)) S.terms = t.terms;
      // (NO NUDGES: the session says xAI's idle timer is off, L.sessionUpdate.)
      S.asked = 0; S.inSpeech = false; S.spokeSinceDone = false; S.idleHit = false; clearTimeout(S.cancelTimer);
      W.send(withScreen(L.sessionUpdate({ voice: S.settings.voice, speed: S.settings.speed, tools: S.tools, context: String(t.context || ""), summary: t.context || resume ? "" : L.summarize(S.history), place: S.place, target: S.target, pick: S.pick, terms: S.terms })));
      // (HISTORY SEEDING: the picked chat's recent messages, unless xAI's resumed talk already has them.)
      if (!(resume && S.conv && S.conv.seeded === S.target.chat)) for (const it of S.items) W.send(it);
      W.seeded = S.target.chat;
      if (S.conv) S.conv.seeded = S.target.chat;
      W.ready = true;
      // (Another chat's "needs you", word for word: force_message is the turn, no response.create.)
      for (const x of S.force.splice(0)) sendForce(x);
      for (const c of A.pre.take()) W.send({ type: "input_audio_buffer.append", audio: c });
      // (CODER'S REPORT, RETOLD: the newest news as material for the voice to say in its own words, never read out.)
      if (lost && !A.vad.talking()) { askResume(lost); if (news.length) S.reports.unshift(...news); }
      else if (news.length && !A.vad.talking()) askRetell(newsOf(news));
      say("");
    };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (er) { return; } onEvent(m); };
    // (Closed by itself, not by our own hang-up: mid-call, or offline, it is a dropped line: the message, and getting it back.)
    ws.onclose = () => { if (W.ws === ws) { const use = lineInUse(); W.ws = null; W.ready = false; W.line.dropped(); S.aiBusy = false; if (W.down || use || (!S.muted && !navigator.onLine)) goDown(); lineClosed(); } };
    ws.onerror = () => { /* onclose follows */ };
  }
  function hangUp() { const ws = W.ws; W.ws = null; W.ready = false; S.aiBusy = false; try { if (ws) ws.close(); } catch (e) { /* closed */ } if (ws) lineClosed(); }
  // (THE LINE CLOSED, every way: the app lets go of the computer, so the "using your computer" tag and edge go. 2026-12-20.)
  function lineClosed() { try { if (app && typeof app.lineClosed === "function") app.lineClosed(); } catch (e) { /* told next time */ } }
  async function onEvent(m) {
    const t = String((m && m.type) || "");
    if (t && t !== "ping") { W.heardBy = 0; W.probeBy = 0; } // (the line is alive)
    if (S.conv) S.conv.at = Date.now();
    if (t === "conversation.created") { const id = String((m.conversation && m.conversation.id) || ""); if (id && (!S.conv || S.conv.id !== id)) S.conv = { id, at: Date.now(), seeded: W.seeded || "" }; return; }
    if (t === "response.output_audio.delta" || t === "response.audio.delta") {
      const item = String(m.item_id || ""), rid = String(m.response_id || "");
      // (Late audio of an answer that was talked over is dropped: its item was cut, or its response cancelled.)
      if ((item && S.cut.has(item)) || (rid && S.dropResp.has(rid)) || (!item && !rid && S.dropAnon)) return;
      if (item && rid && S.forcedResp.has(rid)) S.forced.add(item);
      if (m.delta) play(m.delta, item);
      return;
    }
    if (t === "response.created") {
      S.aiBusy = true; S.askAt = 0; S.callsInResponse = false; S.dropAnon = false;
      S.resp = String((m.response && m.response.id) || "");
      // (The response xAI makes for a force_message line we just sent: that line is said in full, never cut.)
      if (S.retellCard !== undefined) { S.respCard = S.retellCard && S.resp ? { resp: S.resp, ...S.retellCard } : null; S.retellCard = undefined; }
      if (S.forceNext > 0) { S.forceNext--; if (S.resp) S.forcedResp.add(S.resp); }
      else if (S.asked > 0) S.asked--; // (one we asked for: a tool's output, or a report to retell)
      else if (S.spokeSinceDone && !S.idleHit) S.spokeSinceDone = false; // (the answer to what the person said)
      // (NO NUDGES, owner 2026-12-20: an answer nobody asked for and no speech started: xAI's idle check-in ("Sounds like you
      //  might've gone quiet"), or anything else unasked. Cancelled at once, never played or kept in the Transcript.)
      else cancelUnasked(S.resp);
      return;
    }
    if (/^(conversation\.item\.(added|created|done)|response\.output_item\.(added|done))$/.test(t) && m.item && m.item.type === "force_message" && m.item.id) { S.forced.add(String(m.item.id)); return; }
    // (The person's turn, waiting for its answer: kept until a finished answer, so a drop before it can bring it back.)
    if (t === "input_audio_buffer.committed") { S.pendingTurn = { text: "", at: Date.now() }; return; }
    if (t === "input_audio_buffer.speech_started") { S.lostTurn = null; S.awaiting = false; S.inSpeech = true; S.spokeSinceDone = true; S.idleHit = false; S.telling = null; talkedOver(); return; } // (the person talks over the AI: it stops)
    // (NO NUDGES: xAI's idle timer is never turned on, but if its event comes anyway (live test 2026-12-18: it fired after
    //  "off"), the silent turn's answer is cancelled and the timer is said off again.)
    if (t === "input_audio_buffer.timeout_triggered") { S.idleHit = true; W.send(L.idleOff()); return; }
    if (t === "input_audio_buffer.speech_stopped") { S.inSpeech = false; return; }
    if (t === "response.output_audio_transcript.delta" && m.item_id && typeof m.delta === "string") {
      const k = String(m.item_id); S.tx.set(k, (S.tx.get(k) || "") + m.delta); if (S.tx.size > 50) S.tx.delete(S.tx.keys().next().value);
      // (A LEAKED MARKUP BLOCK, live test 2026-12-20: after "Quiet until then." the voice went on with "<system_warning>Reminder:
      //  Do not mention ... </system_warning>". The moment its words start such a tag, its sound stops and the answer is cut.)
      if (L.leakStart(S.tx.get(k)) && !S.leakCut.has(k)) {
        S.leakCut.add(k); stopPlayback();
        const rid = S.resp; if (rid) S.dropResp.add(rid); else S.dropAnon = true;
        if (W.ready && S.aiBusy) W.send(rid ? { type: "response.cancel", response_id: rid } : { type: "response.cancel" });
      }
      return;
    }
    if (t === "response.output_audio_transcript.done" && m.transcript) {
      const item = String(m.item_id || "");
      const c = item && S.cut.get(item);
      S.tx.delete(item);
      if (c) { if (c.kept) return; const text = L.cutTranscript(c.text || m.transcript, c.heardMs, c.sentMs, !!c.partial); if (text) remember("ai", text, item); return; }
      if (m.response_id && S.unasked.has(String(m.response_id))) return; // (NO NUDGES: an unasked answer, cancelled, isn't kept)
      noteCheck(m.transcript);
      remember("ai", m.transcript, item);
      return;
    }
    if (t === "conversation.item.truncated") {
      // (If xAI sends the answer's words as cut on its side, those are what the Transcript keeps.)
      const it = m.item || {};
      const words = m.transcript || (Array.isArray(it.content) && it.content[0] && it.content[0].transcript) || "";
      // (A cut answer ends with "…", whoever cut its words: live test 2026-12-18 showed xAI's cut words replacing the line without it.)
      if (words && m.item_id) setLine(String(m.item_id), L.cutTranscript(words, 1, 1, true));
      return;
    }
    // (heardAt: when the person was last heard saying something; the app lets the voice answer "Allow?" or go on after a pause
    //  only on words heard after the question. 2026-12-19.)
    if (/^conversation\.item\.input_audio_transcription\.(completed|done)$/.test(t) && m.transcript && S.pendingTurn) S.pendingTurn.text = String(m.transcript); // (the words of the turn awaiting its answer)
    if (/^conversation\.item\.input_audio_transcription\.(completed|done)$/.test(t) && m.transcript) { S.heardAt = Date.now(); remember("person", m.transcript); return; }
    if (t === "response.function_call_arguments.done") {
      if (!S.calls) S.loudCall = false;
      S.calls++; S.callsInResponse = true;
      // (stop_updates is the overlay's own: no more progress lines for this task. With a chat it goes to the app: that chat's
      //  "needs you" stays quiet. 2026-12-20.)
      // (THE PERSON'S OWN WORDS, 2026-12-19: with send_to_chat and start_chat, what the person said in this chat since the voice
      //  last sent to it, so Coder sees their words as well as the voice's message; L.personWords, L.addPersonWords.)
      const sendsTo = SENDS.has(m.name) ? String(S.target.chat || "") : null;
      const words = sendsTo != null ? L.personWords(S.history, { chat: sendsTo, since: Math.max(S.sentAt[sendsTo] || 0, S.openedAt || 0) }) : "";
      const out = m.name === "stop_updates" && L.quietOnly(m.arguments) ? (P.stop(), JSON.stringify({ ok: true, note: "No more updates until it finishes; its answer still comes." })) : app ? await app.tool(m.name, withHeard(m.name, m.arguments || "{}"), S.heardAt || 0, words).catch(() => JSON.stringify({ error: "The app didn't answer." })) : "{}";
      if (sendsTo != null && !/"error"\s*:/.test(String(out))) S.sentAt[sendsTo] = Date.now();
      remember("tool", m.name + " " + String(out).slice(0, 160));
      // (WAITING ON ITS OWN QUESTION: the answer tool ends the wait; a result that asks the person (ask, needs) starts it.)
      if (L.ANSWER_TOOLS.includes(m.name)) S.awaiting = false;
      if (L.awaitsAnswer(out)) S.awaiting = true;
      // (A waiting step the voice read itself (read_chat2) and then asks about counts as heard once that answer is said to the
      //  end, like a retold one. Live test 2026-12-18.)
      if (m.name === "read_chat2") { let rr = null; try { rr = JSON.parse(out); } catch (e) { rr = null; } if (rr && rr.waitingOn && rr.waitingOn.pid) S.retellCard = { chat: String(rr.chat || S.target.chat), pid: String(rr.waitingOn.pid) }; } // (another chat's question read out counts as heard for that chat: once switched there, the person's yes goes through. Live test 2026-12-20.)
      // (Coder now works on what the voice sent it: no check-in until its report comes back, and the progress clock starts.)
      if (BUSY_TOOLS.has(m.name) && !/"error"\s*:/.test(String(out))) { S.coderBusy = true; S.progN = 0; P.start(Date.now()); }
      if (m.name === "stop_chat2") { S.coderBusy = false; P.stop(); }
      W.send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: m.call_id, output: String(out) } });
      S.calls--;
      // (QUIET AFTER A PLAIN OK, live test 2026-12-20: after "Approving." the voice added "Quiet now, I'll speak up when it
      //  reports back". When every call of the turn was a hand-over or an answer that just came back ok, the voice already said
      //  its one line: no response.create, so it says nothing more until the report.)
      if (!L.quietOk(m.name, out)) S.loudCall = true;
      // ("When several calls occur, return all outputs before sending response.create.")
      if (!S.calls && !S.loudCall) { S.callsInResponse = false; return; }
      if (!S.calls && !S.aiBusy) { S.callsInResponse = false; W.ask({ type: "response.create" }); }
      return;
    }
    if (t === "response.done") {
      const rd = m.response || {};
      if (S.pendingTurn && L.answered(rd, S.callsInResponse) && !S.forcedResp.has(String(rd.id || ""))) S.pendingTurn = null;
      if (S.respCard && rd.id === S.respCard.resp) { if (rd.status === "completed") S.heardCard = { chat: S.respCard.chat, pid: S.respCard.pid }; S.respCard = null; }
    }
    if (t === "response.done") { S.aiBusy = false; if (!m.response || m.response.status === "completed") S.telling = null; if (S.callsInResponse && !S.calls) { S.callsInResponse = false; if (S.loudCall) W.ask({ type: "response.create" }); } return; }
    // (Cancelling an answer xAI had already finished or cancelled itself, or a cut it doesn't need, isn't a problem for the person.)
    if (t === "error" && /cancel|truncat|no active response/i.test(String((m.error && (m.error.code + " " + m.error.message)) || ""))) return;
    // (A response.create xAI refused never starts: it isn't waited for.)
    if (t === "error" && S.asked > 0 && /response/i.test(String((m.error && (m.error.code + " " + m.error.message)) || ""))) S.asked--;
    if (t === "error") say(String((m.error && m.error.message) || "The voice model had a problem.").slice(0, 160));
  }
  // TALKED OVER: stop at once, then tell the voice model what was heard (nothing extra when nothing was playing).
  // (A CLEAN INTERRUPT, live test 2026-12-20: xAI's server VAD cancels an answer still being made by itself, so our
  //  response.cancel only follows CANCEL_WAIT_MS later, and only if that same answer is still in progress.)
  function talkedOver() {
    const now = clock();
    const cut = A.head.queued(now).map((item) => ({ item, heardMs: A.head.heardMs(item, now), sentMs: A.head.sentMs(item), forced: S.forced.has(item) }));
    stopPlayback();
    const generating = S.aiBusy && !S.forcedResp.has(S.resp);
    if (generating) {
      // (Its late audio is dropped from now on, whoever cancels it.)
      const rid = S.resp;
      if (rid) S.dropResp.add(rid); else S.dropAnon = true;
      clearTimeout(S.cancelTimer);
      S.cancelTimer = setTimeout(() => { if (W.ready && S.aiBusy && S.resp === rid) W.send(rid ? { type: "response.cancel", response_id: rid } : { type: "response.cancel" }); }, L.CANCEL_WAIT_MS);
    }
    const msgs = L.interruptMessages({ cut });
    if (!msgs.length) return;
    for (const c of cut) {
      if (c.forced) continue;
      const partial = generating; // (cut while being made: its words so far are what there is)
      S.cut.set(c.item, { heardMs: c.heardMs, sentMs: c.sentMs, text: S.tx.get(c.item) || "", partial });
      if (S.cut.size > 50) S.cut.delete(S.cut.keys().next().value);
      cutLine(c.item);
      if (partial && !S.history.some((h) => h.who === "ai" && h.item === c.item)) {
        const t = L.cutTranscript(S.tx.get(c.item) || "", c.heardMs, c.sentMs, true);
        if (t) { remember("ai", t, c.item); S.cut.get(c.item).kept = true; }
      }
    }
    for (const x of msgs) W.send(x);
  }
  // (An answer's Transcript line, already kept, cut to about the part heard.)
  function cutLine(item) {
    const c = S.cut.get(item);
    const i = S.history.findIndex((h) => h.who === "ai" && h.item === item);
    if (!c || i < 0) return;
    setLine(item, L.cutTranscript(S.history[i].text, c.heardMs, c.sentMs, !!c.partial));
  }
  function setLine(item, text) {
    const i = S.history.findIndex((h) => h.who === "ai" && h.item === item);
    if (i < 0) return;
    const s = L.plainSpeech(text);
    if (s) S.history[i].text = s; else S.history.splice(i, 1);
    drawTranscript();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { if (app) app.saveHistory(S.history, S.place).catch(() => {}); }, 800);
  }
  /** The line went dead: dropped, and the person told; talking connects again (and carries on the same talk). */
  function lineLost() {
    const ws = W.ws;
    W.ws = null; W.ready = false; W.heardBy = 0; W.probeBy = 0; W.wasTalking = false; W.line.lost(); S.aiBusy = false;
    try { if (ws) ws.close(); } catch (e) { /* gone */ }
    lineClosed();
    say(L.NET_LOST);
    goDown();
  }
  // ── A LINE THAT DROPS MID-CALL (owner-approved, 2026-12-20) ──
  // NET_LOST at once; the person's unanswered turn is kept; reconnecting waits for navigator.onLine, then backs off
  // (L.retryDelay) and opens a line only if something needs one; otherwise the message just goes and talking connects.
  const lineInUse = () => S.aiBusy || playing() || S.calls > 0 || !!S.pendingTurn || (A.vad.talking() && !S.muted);
  const needsLine = () => !!S.lostTurn || S.reports.length > 0 || S.force.length > 0 || (!!S.settings.alwaysConnected && !S.muted);
  function goDown() {
    if (S.pendingTurn) { S.lostTurn = S.pendingTurn; S.pendingTurn = null; }
    // (News cut off by it is told again on the next line, twice at most.)
    const n = S.telling; S.telling = null;
    if (n && (!n.chat || n.chat === S.target.chat) && (n.again || 0) < 2) S.reports.unshift({ ...n, again: (n.again || 0) + 1 });
    W.line.lost();
    if (!W.down) { W.down = true; W.tries = 0; W.retryAt = Date.now() + L.retryDelay(0); }
    say(L.NET_LOST);
  }
  /** Online again and nothing needs a line: the message goes; the next talking connects as usual. */
  function netBack() { W.down = false; W.tries = 0; W.retryAt = 0; if (S.note === L.NET_LOST) say(""); }
  /** The computer went offline during a call: the line is dead (it would close by itself a moment later). */
  function wentOffline() {
    if (!S.open || W.down || !(W.ws || W.connecting)) return;
    const use = lineInUse();
    const ws = W.ws;
    if (ws) { W.ws = null; W.ready = false; W.heardBy = 0; W.probeBy = 0; W.wasTalking = false; S.aiBusy = false; try { ws.close(); } catch (e) { /* gone */ } }
    if (use || !S.muted) goDown(); else W.line.lost();
  }
  window.addEventListener("offline", wentOffline);
  window.addEventListener("online", () => { if (W.down) { W.tries = 0; W.retryAt = Date.now(); } });
  /** The lost question, asked once: one response.create, with the person's words. */
  function askResume(lost) { S.awaiting = true; W.ask({ type: "response.create", response: { instructions: L.resumeAsk(lost && lost.text) } }); }
  function sendForce(text) { S.forceNext++; W.send(L.forceMessage(text)); }

  // Every 200 ms: connect when the person talks, hang up after the quiet time (QUIET_MS), say news that waited.
  // (NO NUDGES: nothing here ever sends response.create but a report to retell; the dead-line probe is a session.update.)
  setInterval(() => {
    const busy = S.aiBusy || playing() || S.calls > 0 || W.connecting;
    // (A DEAD LINE: the person stopped talking and xAI sent nothing back but pings within HEARD_MS.)
    const talkNow = A.vad.talking() && !S.muted;
    if (W.ready && W.wasTalking && !talkNow && !W.heardBy) W.heardBy = Date.now() + L.HEARD_MS;
    W.wasTalking = W.ready && talkNow;
    // (Noise isn't speech, live test 2026-12-18: a hiss with nothing back from xAI was taken for a dead line. So nothing back
    //  first sends a harmless setting (the speed, as is) that xAI always confirms; only no answer to that either is a dead line.)
    if (W.ready && W.heardBy && Date.now() > W.heardBy) { W.heardBy = 0; W.probeBy = Date.now() + L.PROBE_MS; W.send({ type: "session.update", session: { audio: { output: { speed: L.clampSpeed(S.settings.speed) } } } }); }
    if (W.ready && W.probeBy && Date.now() > W.probeBy) lineLost();
    // (A DROPPED LINE: offline is noticed even without its event; online again, a try after the backoff, never in a loop.)
    if (S.open && !W.down && (W.ws || W.connecting) && !navigator.onLine) wentOffline();
    if (S.open && W.down && !W.ws && !W.connecting && navigator.onLine && W.tries < L.RETRY_TRIES && Date.now() >= W.retryAt) {
      if (needsLine()) { W.tries++; W.retryAt = Date.now() + L.retryDelay(W.tries); W.retrying = true; connect(); } else netBack();
    }
    if (W.ready) {
      // (News that came while the voice was busy, said now that it is quiet.)
      if (S.reports.length && !busy && !A.vad.talking() && !askHeld()) { const news = S.reports.splice(0); askRetell(newsOf(news)); }
    }
    // (SPOKEN PROGRESS: due, and nobody is speaking: what Coder is doing now, in a short line.)
    if (S.open && P.due({ now: Date.now(), busy: A.vad.talking() || busy || S.force.length > 0 || S.reports.length > 0 })) progressUpdate();
    const act = W.line.step({ now: Date.now(), talking: A.vad.talking(), aiBusy: busy, report: S.reports.length > 0 || S.force.length > 0, muted: S.muted, open: S.open, quiet: L.quietFor(S.awaiting) });
    // (While the line is down, talking connects too, but only on the backoff's clock: never a token asked every tick.)
    if (act === "connect" && W.down) { if (!navigator.onLine || Date.now() < W.retryAt) W.line.lost(); else { W.tries++; W.retryAt = Date.now() + L.retryDelay(W.tries); connect(); } }
    // (No pass was to be had: the next is asked for after a wait that grows, whether talking or news wants it. It was every tick.)
    else if (act === "connect" && Date.now() < W.holdUntil) W.line.lost();
    else if (act === "connect") connect();
    // (Closed after the wait, it says nothing more; the question stays in the history for the next connection.)
    else if (act === "disconnect") { S.awaiting = false; hangUp(); }
  }, 200);

  // SPOKEN PROGRESS: the picked chat's latest step (read_chat2, read-only), said as one short plain line.
  async function progressUpdate() {
    const out = app ? await app.tool("read_chat2", "{}").catch(() => "") : "";
    let r = null; try { r = JSON.parse(out); } catch (e) { r = null; }
    const quiet = !A.vad.talking() && !S.aiBusy && !playing() && !S.calls;
    // (The turn ended or waits for the person meanwhile: the report says it; someone started speaking: this one is skipped.)
    if (!P.active() || !S.open || S.muted || !quiet || (r && r.status && r.status !== "working")) { P.unsay(); return; }
    const steps = r && Array.isArray(r.recentSteps) ? r.recentSteps : [];
    const text = L.progressLine((r && r.lastStep) || steps[steps.length - 1] || null, S.progN++);
    remember("ai", text);
    if (W.ready) sendForce(text); else S.force.push(text);
  }

  // ── REPORTS ──
  // THE PICKED CHAT'S NEWS (its approval, its answer, its failure), retold in the voice's own words.
  async function report(r) {
    if (!r || !r.text) return;
    if (r.chat && r.chat !== S.target.chat) return; // (switched away since)
    S.coderBusy = false; P.stop(); // (the picked chat answered, asks or failed: the person is the one awaited now)
    // (CODER'S REPORT, RETOLD, owner 2026-12-17: "talking naturally like summarizing". The report goes to the voice as
    // material in clear markers, L.retell; the voice says what happened in a sentence or three, the result first.)
    if (W.ready && !S.aiBusy && !S.calls && !askHeld()) { askRetell(r); return; }
    S.reports.push(r); // (the line connects for it: an answer, approval or problem is retold, and the person can answer by voice)
  }
  // ONLY THE QUESTION THE PERSON HEARD (audit + live test 2026-12-18: the person answered alpha.txt on the card, Coder asked
  // about beta.txt, and a "yes" said before the voice told of it allowed beta). A waiting step counts as heard once the voice
  // has said its question to the end; the voice's answer_approval and approve_plan carry that step's id, and the page refuses
  // any other.
  function withHeard(name, argsText) {
    if (name !== "answer_approval" && name !== "approve_plan") return argsText;
    let a = {}; try { a = JSON.parse(argsText) || {}; } catch (e) { a = {}; }
    const h = S.heardCard && S.heardCard.chat === S.target.chat ? S.heardCard.pid : "";
    return JSON.stringify({ ...a, pid: h || "unheard" });
  }
  /** Reports that waited together: every finished one told (L.mergeReports), never only the newest; a waiting step or a
   *  problem, the newest, is what is said then (it waits on the person). Live test 2026-12-18. */
  function newsOf(news) { const xs = news.filter((r) => r && r.kind === "answer"); return xs.length === news.length ? L.mergeReports(xs) : news[news.length - 1]; }
  function askRetell(r) {
    S.telling = r || null;
    if (r && r.kind === "needs") S.awaiting = true; // (Coder's approval or plan, read out: the person is asked)
    S.retellCard = r && r.kind === "needs" && r.card && r.card.pid ? { chat: String(r.chat || S.target.chat), pid: String(r.card.pid) } : null;
    // (NEVER READ OUR NOTES ALOUD, live test 2026-12-20: the report's facts alone as an item, what to do with them only in
    //  response.create's instructions, so the voice can't echo our guidance as if it were the result.)
    W.send(L.retellItem(r));
    W.ask({ type: "response.create", response: { instructions: L.retell(r) } });
  }
  // (A CHEAP GUARD, 2026-12-20: the voice's own words with one of our instruction phrases in them is a defect: logged for the
  //  debug log (the console, read over CDP) and kept in S.defects; nothing on screen.)
  function noteCheck(text) {
    const hit = L.noteSaid(text);
    if (!hit) return;
    const d = { at: Date.now(), phrase: hit, said: String(text || "").slice(0, 300) };
    S.defects = (S.defects || []).concat(d).slice(-20);
    try { console.warn("[voice defect] read an instruction aloud:", JSON.stringify(d)); } catch (e) { /* no console */ }
  }
  function say(text) { S.note = String(text || ""); $("note").textContent = S.note; }
  // ANOTHER CHAT NEEDS THE PERSON: the line above the bubble, and said once, exactly, with force_message (cheap, no answer).
  function alerted(a) {
    S.alert = a && a.chat ? a : null;
    drawPicker();
    if (!S.alert || S.said.has(S.alert.chat) || !S.open) return;
    S.said.add(S.alert.chat);
    const text = String(S.alert.title || "A chat") + " needs you.";
    remember("ai", text);
    if (W.ready) sendForce(text); else S.force.push(text);
  }
  // A SWITCH (the picker, ⌘N / ⌘1–⌘5, or the voice's switch_chat): new instructions and the chat's messages for the voice.
  function targeted(p) {
    if (!p || !p.target) return;
    const was = S.target.chat;
    // (New chat became the chat it started: the talk so far is marked as said in it, in the voice's own Transcript only.)
    if (p.started && !was) for (const h of S.history) if (!h.chat && !(h.at < S.openedAt)) h.chat = p.target.chat;
    // (A switch ends the old chat's updates; the chat start_chat just made keeps them.)
    if (String(p.target.chat || "") !== was && !p.started) { S.coderBusy = false; P.stop(); }
    S.target = { chat: String(p.target.chat || ""), title: String(p.target.title || "") };
    if (p.pick) S.pick = { ...S.pick, ...p.pick };
    if (Array.isArray(p.chats)) S.chats = p.chats;
    if (Array.isArray(p.update && p.update.session && p.update.session.audio && p.update.session.audio.input.transcription.keyterms)) S.terms = p.update.session.audio.input.transcription.keyterms;
    S.items = Array.isArray(p.items) ? p.items : [];
    S.reports = S.reports.filter((r) => r.chat === S.target.chat);
    if (W.ready && p.update) {
      W.send(withScreen(p.update));
      if (!p.started && S.target.chat !== W.seeded) for (const it of S.items) W.send(it);
      W.seeded = S.target.chat; if (S.conv) S.conv.seeded = S.target.chat;
    }
    alerted(p.alert === undefined ? S.alert : p.alert);
    drawControls();
  }
  async function switchTo(chat) {
    S.menu = "";
    if (chat === S.target.chat) { drawControls(); return; }
    drawControls();
    const r = app ? await app.switchTo(chat).catch(() => null) : null;
    if (r && r.error) say(r.error);
  }

  // ── CLICKS ──
  let hit = false;
  document.addEventListener("mousemove", (e) => {
    const over = !!eyeDrag || !!logoDrag || !!(e.target && e.target.closest && e.target.closest("[data-hit], .pop, .rp"));
    if (over !== hit) { hit = over; if (app) app.interactive(over); }
  });
  document.addEventListener("keydown", (e) => {
    // (The picker's keys, as its menu shows them: ⌘N New chat, ⌘1–⌘5 the Recent chats; Ctrl on Windows.)
    if (!S.place && S.open && signedIn() && (S.mac ? e.metaKey : e.ctrlKey) && !e.altKey) {
      const k = String(e.key || "").toLowerCase();
      if (k === "n") { e.preventDefault(); switchTo(""); return; }
      if (/^[1-5]$/.test(k)) { const c = S.chats.filter((x) => x && x.chat)[Number(k) - 1]; if (c) { e.preventDefault(); switchTo(c.chat); } return; }
    }
    // (Esc closes an open menu or panel only: the voice view is the app and stays up, owner 2026-12-19.)
    if (e.key === "Escape") { if (S.menu || S.pin || S.hov) { S.menu = ""; S.pin = ""; S.hov = ""; S.sub = ""; Panels.closed(); drawControls(); } return; }
    Panels.key(e);
  });
  const saveSettings = (patch) => {
    S.settings = { ...S.settings, ...patch };
    if (A.gain && "volume" in patch) A.gain.gain.value = L.clampVolume(S.settings.volume) / 100;
    if (app) app.set(patch);
    if (W.ready && ("voice" in patch || "speed" in patch)) W.send({ type: "session.update", session: { voice: S.settings.voice, audio: { output: { speed: L.clampSpeed(S.settings.speed) } } } });
  };
  // (THE PICKED CHAT'S OWN SETTINGS: kept by the app for that chat only; the message box and other chats keep theirs.)
  const savePick = (patch) => { S.pick = { ...S.pick, ...patch }; if (app) app.setPick(patch).then((v) => { if (v && v.model) { S.pick = { ...S.pick, ...v }; drawControls(); } }).catch(() => {}); };
  document.addEventListener("click", async (e) => {
    const el = e.target && e.target.closest ? e.target : null;
    if (!el) return;
    const play1 = el.closest("[data-play]");
    if (play1) { e.stopPropagation(); await playSample(play1.dataset.play); return; }
    const sw = el.closest("[data-switch]");
    if (sw) { e.stopPropagation(); switchTo(sw.getAttribute("data-switch") || ""); return; }
    // (The voice view's ✕: quits Go Farther at once, owner 2026-12-19.)
    if (el.closest("[data-quit]")) { if (app && app.quit) app.quit(); return; }
    if (el.closest("#clogo")) return; // (Coder's logo: its press and release do it, below)
    if (el.closest("[data-upd]")) { if (app) app.updateInstall().then((u) => { if (u && u.state) { S.update = u; drawRail(); } }).catch(() => {}); return; }
    // (What's new: Got it marks it seen, the tab and the dot go (the icon too, with no update pending).)
    if (el.closest("[data-news-ok]")) {
      e.stopPropagation(); S.news = null; S.sub = "";
      if (!hasUpdate()) { S.pin = ""; S.hov = ""; }
      if (app && app.newsSeen) app.newsSeen().catch(() => {});
      drawControls(); return;
    }
    // (All updates: See all updates asks the app for every version's notes and turns the box into the list, this version open;
    //  a version's row opens or closes it; Back returns to the short box; Done closes the box.)
    if (el.closest("[data-news-all]")) {
      e.stopPropagation();
      const r = app && app.newsAll ? await Promise.resolve(app.newsAll()).catch(() => null) : null;
      if (!hasNews() || S.sub !== "news") return;
      const vs = r && Array.isArray(r.versions) ? r.versions.filter((v) => v && typeof v.version === "string") : [];
      const cur = r && typeof r.version === "string" ? r.version : S.news.version;
      S.allUpd = { version: cur, versions: vs, open: { [cur]: true } };
      drawControls(); return;
    }
    if (el.closest("[data-news-back]")) { e.stopPropagation(); S.allUpd = null; drawControls(); return; }
    if (el.closest("[data-news-done]")) { e.stopPropagation(); S.allUpd = null; S.sub = ""; drawControls(); return; }
    const ver = el.closest("[data-ver]");
    if (ver && S.allUpd) { e.stopPropagation(); const v = ver.getAttribute("data-ver"); S.allUpd.open = { ...S.allUpd.open, [v]: !S.allUpd.open[v] }; drawControls(); return; }
    // (A click inside Screen control's or Profile's panel shown by pointing keeps it, so a switch, the + list or a field stays
    //  while the mouse goes elsewhere; the Voice panel's choices leave it as it was.)
    if (el.closest("#rail .rp") && (S.hov === "screen" || S.hov === "profile" || S.hov === "settings") && !S.pin) { S.pin = S.hov; S.hov = ""; }
    // (Screen control's and Profile's tabs: voice-panels.js.)
    if (el.closest("#rail [data-screen].dis")) return;
    if (Panels.click(el, e)) return;
    const plc = el.closest("[data-place]");
    if (plc) { if (app && app.go && plc.dataset.place !== (S.one && S.one.now)) app.go(plc.dataset.place); return; }
    const hm = el.closest("[data-shmodel]"), he = el.closest("[data-sheffort]");
    if (hm || he) { S.menu = ""; const h = Panels.helper(); if (hm && hm.dataset.shmodel !== h.model) Panels.setHelper({ model: hm.dataset.shmodel }); else if (he && he.dataset.sheffort !== h.effort) Panels.setHelper({ model: h.model, effort: he.dataset.sheffort }); drawControls(); return; }
    if (el.closest("[data-screen]")) {
      S.screen = !S.screen; S.menu = ""; drawControls();
      if (W.ready && S.instr) W.send({ type: "session.update", session: { instructions: withLine(S.instr) } });
      return;
    }
    if (el.closest("[data-picker]")) {
      S.menu = S.menu === "chats" ? "" : "chats"; drawControls();
      if (S.menu === "chats" && app) app.chats().then((r) => { if (r && Array.isArray(r.chats)) { S.chats = r.chats; drawPicker(); } }).catch(() => {});
      return;
    }
    const p = el.closest("[data-pill]");
    if (p) { S.menu = S.menu === p.dataset.pill ? "" : p.dataset.pill; drawControls(); return; }
    const pick = (attr) => { const x = el.closest("[" + attr + "]"); return x ? x.getAttribute(attr) : null; };
    let v;
    const sr = el.closest("#rail [data-sub]");
    if (sr) { S.sub = sr.dataset.sub; S.sub2 = ""; S.picker = false; S.pin = S.pin || S.hov || "voice"; S.hov = ""; S.menu = ""; drawControls(); return; } // (a click keeps them open)
    const sr2 = el.closest("#rail [data-sub2]");
    if (sr2) { S.sub2 = sr2.dataset.sub2; S.picker = false; S.pin = S.pin || S.hov; S.hov = ""; drawControls(); return; }
    const rb = el.closest("[data-rail]");
    if (rb) {
      const id = rb.dataset.rail;
      if (eyeMoved) { eyeMoved = false; return; } // (that was a drag, not a click)
      if (RAIL_PANELS.has(id)) {
        const was = S.pin || S.hov;
        S.pin = S.pin === id ? "" : id; S.hov = S.pin ? "" : id; S.menu = "";
        if (was !== id) { S.sub = ""; Panels.closed(); Panels.shown(id); }
        drawControls(); return;
      }
      // (The eye hides Coder's window too, as – does, and shows it again only if it hid it: main.js coderEye, 2026-12-20.)
      if (id === "eye") { S.hide = !S.hide; S.pin = ""; S.hov = ""; S.sub = ""; Panels.closed(); S.menu = ""; if (app && app.coderEye && !S.place) app.coderEye(S.hide); drawControls(); autoNews(); return; }
    }
    if (el.closest("[data-transcript]")) { S.transcript = !S.transcript; S.menu = ""; drawControls(); drawTranscript(); return; }
    if ((v = pick("data-vmodel")) !== null) { saveSettings({ voiceModel: v }); S.menu = ""; }
    else if ((v = pick("data-voice")) !== null) { saveSettings({ voice: v }); S.menu = ""; drawTranscript(); }
    else if ((v = pick("data-model")) !== null) { const m = S.pick.models.find((x) => x.id === v) || {}; savePick({ model: v, effort: (m.efforts || []).includes(S.pick.effort) ? S.pick.effort : m.effort || S.pick.effort }); S.menu = ""; }
    else if ((v = pick("data-effort")) !== null) { savePick({ effort: v }); S.menu = ""; }
    else if ((v = pick("data-mode")) !== null) { savePick({ mode: v }); S.menu = ""; }
    else if (el.closest("[data-mute]")) setMuted(!S.muted);
    else if (!el.closest(".pop, .cm, .rp")) { if (!S.menu && !S.pin) return; S.menu = ""; S.pin = ""; S.sub = ""; Panels.closed(); }
    else return;
    drawControls();
  });
  document.addEventListener("input", (e) => {
    if (Panels.input(e)) return;
    const pop = e.target.closest && e.target.closest(".pop, .rp");
    if (e.target.matches("[data-speed]")) { saveSettings({ speed: L.clampSpeed(e.target.value) }); if (pop) pop.firstChild.textContent = "Speaking speed: " + L.clampSpeed(e.target.value).toFixed(1); }
    if (e.target.matches("[data-volume]")) { saveSettings({ volume: L.clampVolume(e.target.value) }); if (pop) pop.firstChild.textContent = "Volume: " + L.clampVolume(e.target.value) + "%"; }
    // (The Voice panel's row shows the new value as the slider moves.)
    for (const k of ["speed", "volume"]) { const v = e.target.matches("[data-" + k + "]") && document.querySelector('#rail [data-sub="' + k + '"] .v'); if (v) v.textContent = subValue(k); }
  });
  document.addEventListener("change", (e) => { if (Panels.change(e)) return; if (e.target.matches("[data-speed], [data-volume]")) drawControls(); });
  // (The mouse wheel over an app row in Screen control's panel scrolls it left and right.)
  document.addEventListener("wheel", (e) => { Panels.wheel(e); }, { passive: false });

  // ── OPEN AND CLOSE ──
  // (OPEN THEN CLOSED QUICKLY, audit 2026-12-18: each opening has its number; after every wait, an opening that was closed
  //  or replaced meanwhile stops there, so a closed bubble never turns itself back on hidden, nor connects a paid line.)
  let openSeq = 0;
  async function opened() {
    const seq = ++openSeq;
    S.opening = true;
    const stale = () => seq !== openSeq || !S.opening;
    const st = app ? await app.state().catch(() => null) : null;
    if (stale()) return;
    if (st) {
      S.settings = { ...S.settings, ...st.settings }; S.tools = st.tools || []; if (st.pick) S.pick = { ...S.pick, ...st.pick }; W.line.setAlways(!!S.settings.alwaysConnected);
      if (st.target) S.target = { chat: String(st.target.chat || ""), title: String(st.target.title || "") };
      S.chats = Array.isArray(st.chats) ? st.chats : []; S.terms = Array.isArray(st.terms) ? st.terms : []; S.mac = st.mac !== false;
      if (st.coder) S.coder = st.coder;
      const was = S.place; S.place = typeof st.place === "string" ? st.place : ""; S.one = st.one || null;
      if (was !== S.place) { S.conv = null; W.seeded = ""; S.heardCard = null; } // (the other place's talk is never carried on)
      if (S.place) S.coder = { state: "open", glow: "", logo: null, rect: null };
      if (st.update) S.update = st.update;
      S.news = st.news && typeof st.news === "object" ? st.news : null;
      if (st.account) S.account = st.account;
    }
    const h = app ? await app.history().catch(() => []) : [];
    if (stale()) return;
    S.history = L.cleanHistory(h);
    S.opening = false;
    S.open = true; S.menu = ""; S.pin = ""; S.hov = ""; S.sub = ""; S.sub2 = ""; S.picker = false; S.transcript = false; S.screen = false; S.note = st && st.note ? st.note : ""; S.openedAt = Date.now(); S.said = new Set(); S.force = []; S.reports = [];
    if (S.place === "coder") S.muted = false; // (started by its own button)
    S.pendingTurn = null; S.lostTurn = null; S.telling = null; W.fails = 0; W.holdUntil = 0;
    S.coderBusy = false; S.progN = 0; P.stop(); S.asked = 0; S.inSpeech = false; S.spokeSinceDone = false; S.idleHit = false; S.unasked = new Set(); clearTimeout(S.cancelTimer);
    S.resp = ""; S.forced = new Set(); S.forcedResp = new Set(); S.forceNext = 0; S.cut = new Map(); S.dropResp = new Set(); S.dropAnon = false; S.tx = new Map();
    document.body.classList.add("on");
    drawControls(); drawTranscript(); drawAccount();
    if (S.place !== "coder") Panels.opened(); // (the Profile icon's picture, Screen control's settings)
    // (Signed out: the card, and no microphone or line until signed in. accountChanged starts them.)
    if (!signedIn()) return;
    if (S.place !== "coder") autoNews();
    // (A Mac hasn't allowed what the screen needs: its Permissions, with "Open System Settings", are open from the start.)
    if (S.place && S.one && S.one.perms && !S.pin) { S.pin = "screen"; S.sub = "perms"; drawControls(); }
    await startAudio();
    if (seq !== openSeq || !S.open) return;
    const waiting = app ? await app.reports().catch(() => []) : [];
    if (seq !== openSeq || !S.open) return;
    for (const r of waiting || []) report(r);
    alerted(st && st.alert);
  }
  function closing() {
    openSeq++; S.opening = false;
    S.open = false; S.menu = ""; clearTimeout(saveTimer); if (S.place) { S.pin = ""; S.hov = ""; S.sub = ""; S.hide = false; Panels.closed(); drawControls(); } hit = false; P.stop();
    W.down = false; W.tries = 0; W.retryAt = 0; W.retrying = false; S.pendingTurn = null; S.lostTurn = null; S.telling = null; W.fails = 0; W.holdUntil = 0;
    document.body.classList.remove("on");
    hangUp(); stopAudio();
    W.line.step({ now: 0, open: false }); // (told at once: opened again before the next tick, another place's voice, talking has to connect anew)
    if (app) app.saveHistory(S.history, S.place).catch(() => {});
  }
  // ── SIGNED IN OR OUT (stage 2, 2026-12-19; voice-card.js, account.js) ──
  function drawAccount() {
    const out = !signedIn();
    document.body.classList.toggle("signin", out);
    if (window.VoiceCard) { if (out) window.VoiceCard.show(S.account); else window.VoiceCard.hide(); }
  }
  /** The app signed in or out (or the browser's sign-in didn't finish: `error`). Signed in, the card goes, the microphone
   *  starts (the voice says nothing: no greeting, owner 2026-12-20); signed out, the line hangs up, the microphone stops and the card shows. */
  async function accountChanged(v) {
    if (!v || typeof v !== "object") return;
    const was = signedIn();
    S.account = v;
    drawAccount();
    if (v.error && !v.signedIn && window.VoiceCard) window.VoiceCard.failed(v.error);
    // (The account was deleted from Profile, 2026-12-19: the card comes back saying so.)
    if (v.deleted && !v.signedIn && window.VoiceCard && window.VoiceCard.note) window.VoiceCard.note("Your account was deleted.");
    if (!v.signedIn && was) { hangUp(); stopAudio(); P.stop(); S.menu = ""; S.pin = ""; S.hov = ""; S.sub = ""; S.coderBusy = false; drawControls(); return; }
    if (v.signedIn && !was && S.open) {
      Panels.opened(); // (the new account's picture for the Profile icon)
      drawControls();
      autoNews();
      await startAudio();
      if (!S.open || !signedIn()) return;
      const waiting = app ? await app.reports().catch(() => []) : [];
      for (const r of waiting || []) report(r);
    }
  }
  // (NO GREETING, owner 2026-12-20: "i dont want it". The voice said and showed "Hi Chris, you're in. What are we working on
  //  today?" after signing in; now it says and shows nothing, and speaks only after the person talks.)

  makeWave();
  requestAnimationFrame(frame);
  if (app) {
    app.onOpen(() => { opened(); });
    app.onClosing(() => closing());
    app.onPick((p) => { if (p) { S.pick = { ...S.pick, ...p }; drawControls(); } });
    app.onReport((r) => { if (S.open) report(r); });
    app.onTarget((p) => targeted(p));
    app.onAlert((a) => { if (S.open) alerted(a); });
    // (The chat being talked in was renamed: the pill and the menu show the new title.)
    if (app.onRetitle) app.onRetitle((r) => { if (!r || !r.chat) return; if (S.target.chat === r.chat) S.target = { ...S.target, title: String(r.title || S.target.title) }; if (Array.isArray(r.chats)) S.chats = r.chats; drawPicker(); });
    if (app.onCoder) app.onCoder((c) => { if (c) { S.coder = c; drawCoder(); } });
    if (app.onAccount) app.onAccount((v) => { accountChanged(v); });
    if (app.onUpdate) app.onUpdate((u) => { if (u) { S.update = u; if (!showUpd() && (S.pin === "update" || S.hov === "update")) { S.pin = ""; S.hov = ""; } drawRail(); } });
    if (app.onScreenChanged) app.onScreenChanged(() => screenChanged());
    if (app.onMute) app.onMute((m) => { if (S.open && S.place === "coder") setMuted(!!(m && m.on)); });
    if (app.onPlaySample) app.onPlaySample((o) => { if (S.open && S.place === "coder" && o && o.voice) playSample(o.voice); });
    app.onSettings((s) => { if (s) {
      // (Voice, speed and volume changed in Coder's Settings while it talks: at once, as from this view's own panel. The new layout.)
      if (S.place) { if (A.gain) A.gain.gain.value = L.clampVolume(s.volume) / 100; if (W.ready && (s.voice !== S.settings.voice || s.speed !== S.settings.speed)) W.send({ type: "session.update", session: { voice: s.voice, audio: { output: { speed: L.clampSpeed(s.speed) } } } }); }
      S.settings = { ...S.settings, ...s }; W.line.setAlways(!!S.settings.alwaysConnected); drawControls(); } });
  }
  // (For pictures of the overlay with no app behind it, and its test: a state set and a still frame drawn; audio heard.)
  window.VoiceOverlay = { S, drawCoder, autoNews, placePop, panels: Panels, accountChanged, hear: (f32) => onMic(f32), targeted, alerted, show(patch, t = 1200) { Object.assign(S, patch || {}); S.open = true; S.still = true; document.body.classList.add("on"); drawControls(); drawTranscript(); drawAccount(); drawWave(t); Panels.opened(); } };
})();
