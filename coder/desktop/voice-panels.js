// THE VOICE VIEW'S PANELS AS LITTLE FLOATING TABS (owner, 2026-12-19; approved mock-ups mdl2, cc10/cc9, prof-23): every option
// in the voice view is an icon in the left menu whose panel opens beside it as separate rounded tabs (pointing shows it, a click
// keeps it, Esc closes); a tab with › opens its own column or box beside it the same way. This file draws Screen control's and
// Profile's panels and does what their tabs do; voice-overlay.js holds the menu, opens and places the panels (fitPanel) and
// gives each click here first.
//   - SCREEN CONTROL: "Screen control" (the switch: the voice uses the screen), "Model" (the screen helper's model), "Effort"
//     (its effort: Low, Medium, High, Extra high; its own tab since 2026-12-21), "App access" (None, Limited, Full: three switches, one on; Limited's apps and
//     Full's never-these apps as one row of real icons, ✕ to remove, + to add from the computer's apps), "Permissions" (the
//     Mac's Screen Recording, Accessibility and Microphone; on Windows the microphone only).
//   - PROFILE: the picture, name and email; Name (a box to change it), Photo (Change photo, Remove photo), Plan, Two-factor,
//     Sign out, and Delete › in a soft red. DELETE › (owner, 2026-12-20) opens its own column of two soft-red tabs, each
//     opening its box beside it:
//       "Delete data on this computer" (moved from Coder's Settings, General): its box says what goes and what stays, and its
//       red Delete works only with DELETE typed (wipe.js; the app then restarts and deletes).
//       "Delete account" (2026-12-19): its box asks "Delete your account?", and its red Delete button works only with DELETE
//       typed (account.js deleteAccount; the app then signs out everywhere and the card says the account was deleted).
//     TWO-FACTOR (2026-12-19, mock-up p3), between Plan and Sign out: "Off ›" or "On ›". Off, its box sets up an authenticator
//     app: "Turn on two-factor", the QR code Supabase makes, "Can't scan?" with the key, six boxes and Turn on. On, its box offers
//     Turn off, which asks for a current code first (account.js twoFactor).
//   - SETTINGS (owner, 2026-12-20: "the language and the colors ... in the settings in command center"; the gear above Profile):
//     "Appearance  Light ›" opens a column Light, Dark (the one in use ✓): the theme Coder's window uses. "Language  English ›"
//     opens a column of the dictation languages (it scrolls): the language Space dictation in Coder uses. Both moved here from
//     Coder's Settings (look.js keeps them and tells Coder's page at once).
(function () {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const GT = '<span class="gt" aria-hidden="true">&#8250;</span>';
  const CK = '<span class="ck" aria-hidden="true">&#10003;</span>';
  /** The screen helper's efforts, each with its one line (owner's mock-up, 2026-12-19). */
  const EFFORTS = [
    { id: "low", name: "Low", line: "Fastest, for simple steps" },
    { id: "medium", name: "Medium", line: "The default" },
    { id: "high", name: "High", line: "Thinks more, slower" },
    { id: "xhigh", name: "Extra high", line: "Thinks the most, slowest" },
  ];
  const THEMES = [{ id: "light", name: "Light" }, { id: "dark", name: "Dark" }];
  const MODES = [["none", "None"], ["limited", "Limited"], ["full", "Full"]];
  const MODE_NAME = { none: "None", limited: "Limited", full: "Full" };
  const PLAN = "Free while testing";
  /** At most this many icons asked for at once in the + list (the rest as the search narrows it). */
  const ICONS_AT_ONCE = 40;
  /** A picture chosen for the profile: at most this big before it is made small in Coder's page. */
  const PHOTO_MAX = 8 * 1024 * 1024;
  /** Delete account's box (owner, 2026-12-19). */
  const DEL_WORD = "DELETE";
  const DEL_TEXT = "This removes what your account has on Go Farther: settings, connectors, plugins, pages and chat records. Chats, memory and files on your computer aren\u2019t touched. This can\u2019t be undone.";
  /** Delete data on this computer's box (owner, 2026-12-20): the same words as Coder's Settings had. */
  const WIPE_TEXT = "This deletes Coder\u2019s chats, undo snapshots, memory, activity, saved settings and logs on this computer, and the voice\u2019s saved words and screen-control settings. Your project files and your account are not touched. This can\u2019t be undone.";
  const WIPE_RESTART = "Go Farther is restarting to delete its data on this computer.";
  /** Whether what is typed lets Delete go: exactly DELETE (spaces around it don't count). */
  const delReady = (v) => String(v == null ? "" : v).trim() === DEL_WORD;
  /** Two-factor's code boxes. */
  const TF_N = 6;
  /** The authenticator's key as it is easier to type: groups of four ("JBSW Y3DP EHPK 3PXP"). */
  const keyGroups = (k) => String(k || "").replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 ");

  function make(ctx) {
    const S = ctx.S, app = ctx.app;
    const P = S.panels = {
      cc: null, // (App access: { mode, apps, blocked, platform, access, screen })
      helper: null, // (the screen helper: { model, effort, models })
      prof: null, // (the profile: { name, email, photo, plan, letter } or { error })
      icons: new Map(), // (an app's name → its icon, a data: URL or "" when it has none)
      asked: new Set(),
      all: null, // (the computer's apps for the + list)
      q: "", // (the + list's search)
      name: null, // (the name being typed)
      del: "", // (what is typed in Delete account's box)
      wipe: "", // (what is typed in Delete data on this computer's box)
      wiped: false, // (the app was asked and is restarting)
      tf: null, // (two-factor: { on } or { error })
      tfSetup: null, // (a new authenticator being set up: { factorId, qr, secret } or { error })
      tfBoxes: Array(TF_N).fill(""), // (the six digits typed)
      tfOff: false, // (Turn off was pressed: a current code is asked)
      look: null, // (Settings: { theme, language, themes, langs })
      err: "",
      busy: "",
    };
    const ccMode = () => (P.cc && MODE_NAME[P.cc.mode] ? P.cc.mode : "limited");
    const list = (which) => (P.cc && Array.isArray(P.cc[which]) ? P.cc[which] : []);
    const listOf = (sub2) => (sub2 === "full" ? "blocked" : "apps");

    // ── LOADING ──
    async function loadScreen() {
      if (!app) return;
      const [cc, h] = await Promise.all([app.computerSettings ? app.computerSettings().catch(() => null) : null, app.screenHelper ? app.screenHelper().catch(() => null) : null]);
      if (cc && typeof cc === "object") P.cc = cc;
      if (h && typeof h === "object" && h.model) P.helper = h;
      ctx.redraw();
    }
    async function loadProfile() {
      if (!app || !app.profile) return;
      const [r, t] = await Promise.all([app.profile().catch(() => null), app.twoFactor ? app.twoFactor().catch(() => null) : null]);
      P.prof = r && typeof r === "object" ? r : { error: "Open Coder to see your profile." };
      if (t && typeof t === "object") P.tf = t.error ? { error: t.error } : { on: t.on === true };
      ctx.redraw();
    }
    async function loadLook() {
      if (!app || !app.look) return;
      const r = await app.look().catch(() => null);
      if (r && typeof r === "object" && r.theme) { P.look = r; ctx.redraw(); }
    }
    /** When the view opens: the avatar for the menu, Screen control's settings and Settings' two values. */
    function opened() { loadProfile(); loadScreen(); loadLook(); }
    /** A panel was shown (pointed at or clicked): its data read again. */
    function shown(id) { if (id === "screen") loadScreen(); if (id === "profile") loadProfile(); if (id === "settings") loadLook(); }

    // ── ICONS ──
    function iconHTML(name, cls) {
      const ic = P.icons.get(name);
      const inner = ic ? '<img src="' + esc(ic) + '" alt="">' : '<span class="lt">' + esc((String(name).trim()[0] || "?").toUpperCase()) + "</span>";
      return '<span class="' + cls + (ic ? " has" : "") + '" data-ic="' + esc(name) + '">' + inner + "</span>";
    }
    /** The real icons of these apps, asked once each; each fills its place when it comes (no redraw). */
    function wantIcons(names) {
      if (!app || !app.computerIcon) return;
      for (const n of names.slice(0, ICONS_AT_ONCE)) {
        if (P.asked.has(n)) continue;
        P.asked.add(n);
        app.computerIcon(n).then((r) => {
          const ic = r && typeof r.icon === "string" && /^data:image\//.test(r.icon) ? r.icon : "";
          P.icons.set(n, ic);
          if (!ic) return;
          for (const el of document.querySelectorAll("#rail [data-ic]")) if (el.dataset.ic === n) { el.classList.add("has"); el.innerHTML = '<img src="' + esc(ic) + '" alt="">'; }
        }).catch(() => { P.icons.set(n, ""); });
      }
    }

    // ── DRAWING ──
    const tab = (attrs, inner, on = false, extra = "") => '<div class="tab' + (on ? " on" : "") + extra + '" role="menuitem" ' + attrs + (on ? " data-anchor" : "") + ">" + inner + "</div>";
    const sw = (on, attrs) => '<span class="sw' + (on ? " on" : "") + '" role="switch" aria-checked="' + !!on + '" ' + attrs + "></span>";
    /** Screen control's panel and the open tab's own column or box. */
    function screenPanel() {
      const h = P.helper || { model: "grok-4.7", effort: "medium", models: [{ id: "grok-4.7", name: "Grok 4.7", efforts: EFFORTS.map((e) => ({ id: e.id, name: e.name })) }] };
      const m = (h.models || []).find((x) => x.id === h.model) || (h.models || [])[0] || { name: "Grok 4.7" };
      const eff = EFFORTS.find((e) => e.id === h.effort) || EFFORTS[1];
      const can = ctx.screenTools();
      // (The new layout: being in Screen control is the switch, and the model and effort are at the bottom right.)
      const own = !!S.place;
      const one = '<div class="rp rs ft" data-panel="screen" data-lv="1" data-dy="-48" role="menu" aria-label="Screen control">' +
        (own ? "" : tab('data-sub="" data-screen aria-description="' + (can ? "On: the voice uses the screen itself" : "App access is None: the voice can't use the screen") + '"', '<span class="nm">Screen control</span>' + sw(S.screen && can, 'aria-label="Screen control"'), false, can ? "" : " dis") +
        tab('data-sub="model" aria-haspopup="true" aria-expanded="' + (S.sub === "model") + '"', '<span class="nm">Model</span><span class="v">' + esc(m.name) + " " + GT + "</span>", S.sub === "model") +
        tab('data-sub="effort" aria-haspopup="true" aria-expanded="' + (S.sub === "effort") + '"', '<span class="nm">Effort</span><span class="v">' + esc(eff.name) + " " + GT + "</span>", S.sub === "effort")) +
        tab('data-sub="access" aria-haspopup="true"', '<span class="nm">App access</span><span class="v">' + esc(MODE_NAME[ccMode()]) + " " + GT + "</span>", S.sub === "access") +
        tab('data-sub="perms" aria-haspopup="true"', '<span class="nm">Permissions</span><span class="v">' + GT + "</span>", S.sub === "perms") +
        "</div>";
      let two = "", three = "", four = "";
      // (MODEL AND EFFORT AS TWO TABS, owner 2026-12-21: "user can't choose effort level". The effort was a third column that
      //  opened only from the model's own tab; now "Model  Grok 4.7 ›" opens the models and "Effort  Medium ›" the efforts of the
      //  model in use, each with its one line and a ✓ on the one in use, as Coder's own model and effort.)
      if (S.sub === "model") {
        two = '<div class="rp sub ft" data-panel="model" data-lv="2" role="menu" aria-label="Model">' + (h.models || []).map((x) =>
          tab('data-hmodel="' + esc(x.id) + '" role="menuitemradio" aria-checked="' + (x.id === h.model) + '"', '<span class="nm">' + esc(x.name) + "</span>" + (x.id === h.model ? CK : ""))).join("") + "</div>";
      }
      if (S.sub === "effort") {
        const mm = (h.models || []).find((x) => x.id === h.model) || (h.models || [])[0];
        const ids = mm && Array.isArray(mm.efforts) && mm.efforts.length ? mm.efforts.map((e) => (typeof e === "string" ? e : e.id)) : EFFORTS.map((e) => e.id);
        two = '<div class="rp sub ft" data-panel="effort" data-lv="2" role="menu" aria-label="Effort">' + EFFORTS.filter((e) => ids.includes(e.id)).map((e) =>
          tab('data-heffort="' + e.id + '" data-hfor="' + esc(mm ? mm.id : h.model) + '" role="menuitemradio" aria-checked="' + (e.id === h.effort) + '"', '<span class="nm">' + esc(e.name) + "<small>" + esc(e.line) + "</small></span>" + (e.id === h.effort ? CK : ""), false, " tall")).join("") + "</div>";
      }
      if (S.sub === "access") {
        const mode = ccMode();
        two = '<div class="rp sub ft" data-panel="access" data-lv="2" data-dy="-48" role="menu" aria-label="App access">' + MODES.map(([k, name]) => {
          const more = k === "limited" ? ' <span class="dim">' + list("apps").length + " app" + (list("apps").length === 1 ? "" : "s") + " " + GT + "</span>" : k === "full" ? ' <span class="dim">' + GT + "</span>" : "";
          return tab('data-sub2="' + (k === "none" ? "" : k) + '"' + (k === "none" ? "" : ' aria-haspopup="true"'), '<span class="nm">' + name + more + "</span>" + sw(mode === k, 'data-ccmode="' + k + '" aria-label="' + name + '"'), S.sub2 === k);
        }).join("") + "</div>";
        if (S.sub2 === "limited" || S.sub2 === "full") {
          const which = listOf(S.sub2), names = list(which);
          wantIcons(names);
          three = '<div class="rp sub fbox apps" data-panel="' + S.sub2 + '" data-lv="3" data-dy="-18">' +
            '<div class="hd">' + (S.sub2 === "full" ? "Full: any app, but never these" : "Limited: the apps it may use") + " \u00b7 " + names.length + "</div>" +
            '<button type="button" class="addp' + (S.picker ? " on" : "") + '" data-addapp aria-label="Add an app">+</button>' +
            '<div class="strip" data-keep="strip-' + S.sub2 + '">' + (names.length ? names.map((n) => '<div class="tile" data-tile="' + esc(n) + '">' + iconHTML(n, "ic") +
              '<span class="tip">' + esc(n) + '</span><button type="button" class="rm" data-rmapp="' + esc(n) + '" aria-label="Remove ' + esc(n) + '">\u2715</button></div>').join("")
              : '<div class="none">' + (S.sub2 === "full" ? "None: Full may use any app." : "No apps yet. Add one with +.") + "</div>") + "</div></div>";
          if (S.picker) four = pickerBox(which);
        }
      }
      if (S.sub === "perms") two = permsBox();
      return one + two + three + four;
    }
    /** The + list: the computer's apps, the open ones first, a search, + to add (a green ✓ when already on the list). */
    function pickerBox(which) {
      return '<div class="rp sub fbox picker" data-panel="picker" data-lv="4">' +
        '<div class="hd">Add an app: the apps on this computer</div>' +
        '<input type="text" class="sr" data-appq data-keep="appq" placeholder="Search apps\u2026" aria-label="Search apps" value="' + esc(P.q) + '" spellcheck="false" autocomplete="off">' +
        '<div class="plist" data-keep="plist">' + pickerRows(which) + "</div>" +
        '<div class="more" role="button" tabindex="0" data-pickapp>' + (P.cc && P.cc.platform === "win32" ? "Choose a program\u2026" : "Choose from the Applications folder\u2026") + "</div></div>";
    }
    function pickerRows(which) {
      if (!P.all) return '<div class="none">Looking at this computer\u2019s apps\u2026</div>';
      const q = P.q.trim().toLowerCase(), have = list(which);
      const rows = P.all.filter((a) => !q || a.name.toLowerCase().includes(q));
      wantIcons(rows.map((a) => a.name));
      if (!rows.length) return '<div class="none">No app called that. Try "Choose\u2026" below.</div>';
      return rows.map((a) => {
        const on = have.some((h) => h.toLowerCase() === a.name.toLowerCase());
        return '<div class="ai' + (on ? " got" : "") + '" data-addname="' + esc(a.name) + '" role="button" tabindex="0" aria-label="' + (on ? esc(a.name) + ": already on the list" : "Add " + esc(a.name)) + '">' + iconHTML(a.name, "ic") + '<span class="nm">' + esc(a.name) + (a.running ? '<small>Open now</small>' : "") + '</span><span class="pl">' + (on ? "\u2713" : "+") + "</span></div>";
      }).join("");
    }
    function permsBox() {
      const c = P.cc || {}, mac = c.platform ? c.platform === "darwin" : S.mac, win = c.platform === "win32";
      const st = (ok, unknown) => (unknown ? '<span class="pv">Not checked yet</span>' : ok ? '<span class="pv ok">' + CK + " Allowed</span>" : '<span class="pv no">Not allowed</span>');
      const row = (k, name, ok, unknown) => '<div class="pr" data-perm="' + k + '"><span class="nm">' + name + "</span>" + st(ok, unknown) +
        (mac || win ? '<button type="button" class="open" data-openperm="' + k + '">' + (mac ? "Open System Settings" : "Open Settings") + "</button>" : "") + "</div>";
      const mic = S.mic === "allowed", micUnknown = !S.mic;
      return '<div class="rp sub fbox perms" data-panel="perms" data-lv="2" data-dy="-6">' + '<div class="hd">' + (mac ? "What the Mac lets Go Farther use" : "What Go Farther may use") + "</div>" +
        (mac ? row("screen", "Screen Recording", c.screen === "granted", !c.platform) + row("access", "Accessibility", c.access === true, !c.platform) : "") +
        row("mic", "Microphone", mic, micUnknown) + "</div>";
    }
    /** The menu's Profile icon: the photo, or the first letter on a light circle. */
    function avatar(cls = "av") {
      const p = P.prof && !P.prof.error ? P.prof : null;
      const letter = p ? String(p.letter || (p.name || p.email || "?")[0] || "?").toUpperCase() : "";
      if (p && p.photo && /^data:image\//.test(p.photo)) return '<span class="' + cls + ' has"><img src="' + esc(p.photo) + '" alt=""></span>';
      return '<span class="' + cls + '">' + (letter ? esc(letter) : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="9" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>') + "</span>";
    }
    function profilePanel() {
      const p = P.prof && !P.prof.error ? P.prof : null;
      const head = '<div class="head" data-sub="">' + avatar("ph") + '<div class="who"><div class="nm">' + esc(p ? p.name : P.prof && P.prof.error ? "Not available" : "Loading\u2026") + '</div><div class="em">' + esc(p ? p.email : (P.prof && P.prof.error) || "") + "</div></div></div>";
      const one = '<div class="rp rs ft" data-panel="profile" data-lv="1" data-dy="-96" role="menu" aria-label="Profile">' + head +
        (p ? tab('data-sub="name" aria-haspopup="true"', '<span class="nm">Name</span><span class="v">' + esc(p.name) + " " + GT + "</span>", S.sub === "name") +
          tab('data-sub="photo" aria-haspopup="true"', '<span class="nm">Photo</span><span class="v">' + GT + "</span>", S.sub === "photo") +
          tab('data-sub=""', '<span class="nm">Plan</span><span class="v">' + esc(p.plan || PLAN) + "</span>") +
          tab('data-sub="twofa" data-twofa aria-haspopup="dialog"', '<span class="nm">Two-factor</span><span class="v">' + (P.tf && !P.tf.error ? (P.tf.on ? "On" : "Off") : "") + " " + GT + "</span>", S.sub === "twofa") +
          tab('data-sub="" data-signout', '<span class="nm so">' + (P.busy === "out" ? "Signing out\u2026" : "Sign out") + "</span>") +
          tab('data-sub="delete" data-delete aria-haspopup="true"', '<span class="nm so">Delete</span><span class="v so">' + GT + "</span>", S.sub === "delete") : "") + "</div>";
      let two = "", three = "";
      if (p && S.sub === "name") two = '<div class="rp sub fbox namebox" data-panel="name" data-lv="2" data-dy="-6"><label class="lb" for="vpName">Your name</label>' +
        '<input type="text" id="vpName" class="in" data-pname data-keep="pname" maxlength="40" autocomplete="name" spellcheck="false" value="' + esc(P.name != null ? P.name : p.name) + '">' +
        (P.err ? '<div class="err" role="alert">' + esc(P.err) + "</div>" : "") +
        '<button type="button" class="bt" data-psave' + (P.busy === "name" ? " disabled" : "") + ">" + (P.busy === "name" ? "Saving\u2026" : "Save") + "</button></div>";
      if (p && S.sub === "photo") two = '<div class="rp sub fbox photobox" data-panel="photo" data-lv="2" data-dy="-6">' +
        '<div class="it" role="button" tabindex="0" data-pphoto>' + (P.busy === "photo" ? "Saving photo\u2026" : "Change photo") + "</div>" +
        (p.photo ? '<div class="it" role="button" tabindex="0" data-prmphoto>' + (P.busy === "rm" ? "Removing\u2026" : "Remove photo") + "</div>" : "") +
        (P.err ? '<div class="err" role="alert">' + esc(P.err) + "</div>" : "") +
        '<input type="file" data-pfile accept="image/jpeg,image/png,image/webp" hidden></div>';
      if (p && S.sub === "twofa") two = twoFactorBox();
      // (Delete ›, owner 2026-12-20: one soft-red tab after Sign out; its column holds the two deletes, each opening its box.)
      if (p && S.sub === "delete") two = '<div class="rp sub ft" data-panel="delete" data-lv="2" role="menu" aria-label="Delete">' +
        tab('data-sub2="wipe" data-wipe aria-haspopup="dialog"', '<span class="nm so">Delete data on this computer</span>', S.sub2 === "wipe") +
        tab('data-sub2="delacct" data-delacct aria-haspopup="dialog"', '<span class="nm so">Delete account</span>', S.sub2 === "delacct") + "</div>";
      if (p && S.sub === "delete" && S.sub2 === "delacct") {
        const busy = P.busy === "del";
        three = '<div class="rp sub fbox delbox" data-panel="delacct" data-lv="3" data-dy="-118" role="dialog" aria-label="Delete your account">' +
          '<div class="dt">Delete your account?</div><p class="dx">' + esc(DEL_TEXT) + "</p>" +
          '<label class="lb" for="vpDel">Type DELETE to confirm</label>' +
          '<input type="text" id="vpDel" class="in" data-pdel data-keep="pdel" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + esc(P.del) + '"' + (busy ? " disabled" : "") + ">" +
          (P.err ? '<div class="err" role="alert">' + esc(P.err) + "</div>" : "") +
          '<div class="dr"><button type="button" class="bt gh" data-pdelno' + (busy ? " disabled" : "") + ">Cancel</button>" +
          '<button type="button" class="bt rd" data-pdelgo' + (busy || !delReady(P.del) ? " disabled" : "") + ">" + (busy ? "Deleting\u2026" : "Delete") + "</button></div></div>";
      }
      if (p && S.sub === "delete" && S.sub2 === "wipe") {
        const busy = P.busy === "wipe" || P.wiped;
        three = '<div class="rp sub fbox delbox wipebox" data-panel="wipe" data-lv="3" data-dy="-118" role="dialog" aria-label="Delete all Go Farther data on this computer">' +
          '<div class="dt">Delete all Go Farther data on this computer?</div><p class="dx">' + esc(P.wiped ? WIPE_RESTART : WIPE_TEXT) + "</p>" +
          '<label class="lb" for="vpWipe">Type DELETE to confirm</label>' +
          '<input type="text" id="vpWipe" class="in" data-pwipe data-keep="pwipe" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + esc(P.wipe) + '"' + (busy ? " disabled" : "") + ">" +
          (P.err ? '<div class="err" role="alert">' + esc(P.err) + "</div>" : "") +
          '<div class="dr"><button type="button" class="bt gh" data-pwipeno' + (busy ? " disabled" : "") + ">Cancel</button>" +
          '<button type="button" class="bt rd" data-pwipego' + (busy || !delReady(P.wipe) ? " disabled" : "") + ">" + (busy ? "Deleting\u2026" : "Delete") + "</button></div></div>";
      }
      return one + two + three;
    }
    /** Two-factor's box (mock-up p3): setting up an authenticator app, or turning it off with a current code. */
    function twoFactorBox() {
      const busy = !!P.busy && P.busy.startsWith("tf");
      const dis = busy ? " disabled" : "";
      const boxes = '<div class="tfc">' + P.tfBoxes.map((d, i) => '<input class="tcb" data-tfcb="' + i + '" data-keep="tfcb' + i + '" inputmode="numeric" autocomplete="' + (i ? "off" : "one-time-code") + '" maxlength="' + TF_N + '" aria-label="Digit ' + (i + 1) + " of " + TF_N + '" value="' + esc(d) + '"' + dis + ">").join("") + "</div>";
      const err = P.err ? '<div class="err" role="alert">' + esc(P.err) + "</div>" : "";
      const box = (inner) => '<div class="rp sub fbox tfbox" data-panel="twofa" data-lv="2" data-dy="-150" role="dialog" aria-label="Two-factor">' + inner + "</div>";
      if (!P.tf) return box('<div class="none">Loading\u2026</div>');
      if (P.tf.error) return box('<div class="err" role="alert">' + esc(P.tf.error) + "</div>");
      if (P.tf.on) {
        if (!P.tfOff) return box('<div class="dt">Two-factor is on</div><p class="dx">Signing in asks for the 6-digit code from your authenticator app.</p>' + err + '<button type="button" class="bt gh" data-tfoff>Turn off</button>');
        return box('<div class="dt">Turn off two-factor</div><p class="dx">Enter the current code from your authenticator app to turn it off.</p>' + boxes + err +
          '<div class="dr"><button type="button" class="bt gh" data-tfno' + dis + ">Cancel</button>" +
          '<button type="button" class="bt rd" data-tfgo' + dis + ">" + (P.busy === "tfoff" ? "Turning off\u2026" : "Turn off") + "</button></div>");
      }
      const st = P.tfSetup;
      if (!st && P.busy !== "tfenroll") enroll();
      const qr = st && !st.error && /^data:image\/svg\+xml[;,]/.test(st.qr) ? '<div class="qr"><img src="' + esc(st.qr) + '" alt="QR code for your authenticator app" width="132" height="132"></div>' : '<div class="qr wait">' + (st && st.error ? "" : "\u2026") + "</div>";
      return box('<div class="dt">Turn on two-factor</div><p class="dx">Scan with your authenticator app, then enter the code it shows.</p>' + (st && st.error ? '<div class="err" role="alert">' + esc(st.error) + "</div>" : qr +
        '<p class="key">Can\u2019t scan? <code data-tfkey>' + esc(keyGroups(st ? st.secret : "")) + "</code></p>" + boxes + err +
        '<button type="button" class="bt" data-tfgo' + (busy || !st ? " disabled" : "") + ">" + (P.busy === "tfon" ? "Turning on\u2026" : "Turn on") + "</button>"));
    }
    async function enroll() {
      if (!app || !app.twoFactorEnroll) return;
      P.busy = "tfenroll";
      const r = await app.twoFactorEnroll().catch(() => null);
      P.busy = "";
      P.tfSetup = r && !r.error && r.factorId ? { factorId: r.factorId, qr: String(r.qr || ""), secret: String(r.secret || "") } : { error: (r && r.error) || "Two-factor could not be set up. Try again." };
      ctx.redraw();
    }
    /** Turn on (the new authenticator's first code) or Turn off (a current code). */
    async function twoFactorGo() {
      if (P.busy) return;
      const code = P.tfBoxes.join("");
      if (!/^\d{6}$/.test(code)) { P.err = "Enter the 6-digit code from your authenticator app."; ctx.redraw(); focusBox(P.tfBoxes.findIndex((d) => !d)); return; }
      const off = !!(P.tf && P.tf.on);
      if (!off && (!P.tfSetup || !P.tfSetup.factorId)) return;
      P.busy = off ? "tfoff" : "tfon"; P.err = ""; ctx.redraw();
      const r = off ? await (app && app.twoFactorDisable ? app.twoFactorDisable(code) : null) : await (app && app.twoFactorEnable ? app.twoFactorEnable(P.tfSetup.factorId, code) : null);
      P.busy = "";
      P.tfBoxes = Array(TF_N).fill("");
      if (r && r.ok) { P.tf = { on: r.on === true }; P.tfSetup = null; P.tfOff = false; P.err = ""; }
      else P.err = (r && r.error) || "Something went wrong. Try again.";
      ctx.redraw();
      if (!(r && r.ok)) focusBox(0);
    }
    function focusBox(i) { const b = document.querySelector('#rail [data-tfcb="' + Math.max(0, Math.min(TF_N - 1, i < 0 ? TF_N - 1 : i)) + '"]'); if (b) { b.focus(); try { b.select(); } catch (e) { /* fine */ } } }
    /** Digits typed or pasted into box `at`: they fill from there on; the next empty box gets the focus (no redraw). */
    function tfFill(at, text) {
      const d = String(text || "").replace(/\D+/g, "").slice(0, TF_N);
      let i = Math.max(0, Math.min(TF_N - 1, at));
      for (const c of d) { if (i >= TF_N) break; P.tfBoxes[i++] = c; }
      for (let j = 0; j < TF_N; j++) { const b = document.querySelector('#rail [data-tfcb="' + j + '"]'); if (b && b.value !== P.tfBoxes[j]) b.value = P.tfBoxes[j]; }
      if (P.err) { P.err = ""; const er = document.querySelector("#rail .tfbox .err"); if (er) er.remove(); }
      focusBox(Math.min(i, TF_N - 1));
    }
    document.addEventListener("paste", (e) => {
      const b = e.target && e.target.matches && e.target.matches("#rail [data-tfcb]") ? e.target : null;
      if (!b) return;
      e.preventDefault();
      const d = String((e.clipboardData && e.clipboardData.getData("text")) || "").replace(/\D+/g, "");
      if (d) tfFill(d.length >= TF_N ? 0 : Number(b.dataset.tfcb), d);
    });
    document.addEventListener("focusin", (e) => { if (e.target && e.target.matches && e.target.matches("#rail [data-tfcb]")) { try { e.target.select(); } catch (er) { /* fine */ } } });
    /** SETTINGS (2026-12-20): Appearance › (Light, Dark) and Language › (the dictation languages, a list that scrolls). */
    function settingsPanel() {
      const lk = P.look || { theme: "light", language: "en", themes: THEMES, langs: [{ id: "en", name: "English" }] };
      const themes = lk.themes && lk.themes.length ? lk.themes : THEMES;
      const langs = lk.langs && lk.langs.length ? lk.langs : [{ id: "en", name: "English" }];
      const tName = (themes.find((t) => t.id === lk.theme) || themes[0]).name;
      const lName = (langs.find((l) => l.id === lk.language) || { name: "English" }).name;
      const one = '<div class="rp rs ft" data-panel="settings" data-lv="1" data-dy="-24" role="menu" aria-label="Settings">' +
        tab('data-sub="appearance" aria-haspopup="true"', '<span class="nm">Appearance</span><span class="v">' + esc(tName) + " " + GT + "</span>", S.sub === "appearance") +
        tab('data-sub="language" aria-haspopup="true"', '<span class="nm">Language</span><span class="v">' + esc(lName) + " " + GT + "</span>", S.sub === "language") +
        "</div>";
      let two = "";
      const pick = (attr, id, name, on) => tab(attr + '="' + esc(id) + '" role="menuitemradio" aria-checked="' + on + '"', '<span class="nm">' + esc(name) + "</span>" + (on ? CK : ""));
      if (S.sub === "appearance") two = '<div class="rp sub ft" data-panel="appearance" data-lv="2" role="menu" aria-label="Appearance">' + themes.map((t) => pick("data-theme", t.id, t.name, t.id === lk.theme)).join("") + "</div>";
      if (S.sub === "language") two = '<div class="rp sub ft" data-panel="language" data-lv="2" role="menu" aria-label="Dictation language">' +
        '<div class="vl" data-keep="ll" data-fit>' + langs.map((l) => pick("data-lang", l.id, l.name, l.id === lk.language)).join("") + "</div></div>";
      return one + two;
    }
    function panel(id) { return id === "screen" ? screenPanel() : id === "profile" ? profilePanel() : id === "settings" ? settingsPanel() : ""; }

    // ── DOING ──
    async function saveCC(patch) {
      const was = P.cc;
      P.cc = { ...(P.cc || {}), ...patch };
      ctx.redraw();
      const r = app && app.computerSave ? await app.computerSave(patch).catch(() => null) : null;
      if (r && typeof r === "object" && r.mode) P.cc = r; else if (!r) P.cc = was;
      ctx.redraw();
      return P.cc;
    }
    async function setMode(k) {
      if (!MODE_NAME[k] || ccMode() === k) return; // (the one already on: nothing)
      const from = ccMode();
      const v = await saveCC({ mode: k });
      // (The first time Limited or Full is chosen on a Mac: its two permissions asked, as Settings did.)
      if (from === "none" && k !== "none" && v && v.platform === "darwin" && (!v.access || v.screen !== "granted") && app.computerAskAccess) app.computerAskAccess().then((x) => { if (x && x.mode) { P.cc = x; ctx.redraw(); } }).catch(() => {});
      ctx.modeChanged(k);
    }
    function addApp(which, name) {
      const n = String(name || "").trim().slice(0, 80);
      if (!n || list(which).some((x) => x.toLowerCase() === n.toLowerCase())) return;
      saveCC({ [which]: [...list(which), n] });
    }
    function removeApp(which, name) { saveCC({ [which]: list(which).filter((x) => x !== name) }); }
    async function openPicker() {
      S.picker = !S.picker; P.q = "";
      ctx.redraw();
      if (S.picker && !P.all && app && app.computerApps) {
        const r = await app.computerApps().catch(() => null);
        const apps = r && Array.isArray(r.apps) ? r.apps.filter((a) => a && a.name) : [];
        // (The apps open now first, then by name.)
        P.all = apps.map((a, i) => ({ name: String(a.name), running: !!a.running, i })).sort((a, b) => (b.running - a.running) || a.name.localeCompare(b.name));
        ctx.redraw();
      }
    }
    async function saveName() {
      const i = document.querySelector("#rail [data-pname]");
      const v = i ? i.value : P.name || "";
      if (!v.trim()) { P.err = "Type a name, 1 to 40 characters."; ctx.redraw(); return; }
      P.busy = "name"; P.err = ""; ctx.redraw();
      const r = app && app.profileSetName ? await app.profileSetName(v).catch(() => null) : null;
      P.busy = "";
      if (r && r.ok) { P.prof = { ...P.prof, name: r.name || v.trim() }; P.name = null; S.sub = ""; }
      else P.err = (r && r.error) || "The name could not be saved.";
      ctx.redraw();
    }
    async function setPhoto(file) {
      if (!file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type || "")) { P.err = "Pick a picture (JPEG, PNG or WebP)."; ctx.redraw(); return; }
      if (file.size > PHOTO_MAX) { P.err = "That picture is too big (8 MB at most)."; ctx.redraw(); return; }
      P.busy = "photo"; P.err = ""; ctx.redraw();
      const data = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(String(f.result || "")); f.onerror = () => ok(""); f.readAsDataURL(file); });
      const r = data && app && app.profileSetPhoto ? await app.profileSetPhoto({ data: data.replace(/^data:[^,]*,/, ""), type: file.type }).catch(() => null) : null;
      P.busy = "";
      if (r && r.ok) { P.prof = { ...P.prof, photo: r.photo || P.prof.photo }; S.sub = ""; } else P.err = (r && r.error) || "The photo could not be saved.";
      ctx.redraw();
      if (r && r.ok && !r.photo) loadProfile();
    }
    async function removePhoto() {
      P.busy = "rm"; P.err = ""; ctx.redraw();
      const r = app && app.profileRemovePhoto ? await app.profileRemovePhoto().catch(() => null) : null;
      P.busy = "";
      if (r && r.ok) { P.prof = { ...P.prof, photo: "" }; S.sub = ""; } else P.err = (r && r.error) || "The photo could not be removed.";
      ctx.redraw();
    }
    /** Delete account's red button: only with DELETE typed. Done, the app signs out everywhere (main.js) and the card comes back
     *  saying the account was deleted; this panel is closed. */
    async function deleteAccount() {
      if (P.busy === "del" || !delReady(P.del)) return;
      P.busy = "del"; P.err = ""; ctx.redraw();
      const r = app && app.account && app.account.deleteAccount ? await app.account.deleteAccount(DEL_WORD).catch(() => null) : null;
      P.busy = "";
      if (r && r.ok) { P.prof = null; P.del = ""; S.pin = ""; S.hov = ""; S.sub = ""; S.sub2 = ""; }
      else P.err = (r && r.error) || "The account could not be deleted. Try again.";
      ctx.redraw();
    }
    /** Delete data on this computer's red button: only with DELETE typed. The app checks the word again, leaves a note and
     *  restarts; the next start deletes (wipe.js). */
    async function wipe() {
      if (P.busy === "wipe" || P.wiped || !delReady(P.wipe)) return;
      P.busy = "wipe"; P.err = ""; ctx.redraw();
      const r = app && app.wipe ? await app.wipe(DEL_WORD).catch(() => null) : null;
      P.busy = "";
      if (r && r.ok) P.wiped = true;
      else P.err = (r && r.error) || "It couldn\u2019t be started. Try again.";
      ctx.redraw();
    }
    /** A click in one of these panels: done here (true), or left to the overlay (false). */
    function click(el, e) {
      let x;
      if ((x = el.closest("#rail [data-ccmode]"))) { e.stopPropagation(); setMode(x.dataset.ccmode); return true; }
      if ((x = el.closest("#rail [data-rmapp]"))) { e.stopPropagation(); removeApp(listOf(S.sub2), x.dataset.rmapp); return true; }
      if (el.closest("#rail [data-addapp]")) { openPicker(); return true; }
      if ((x = el.closest("#rail [data-addname]"))) { if (!x.classList.contains("got")) addApp(listOf(S.sub2), x.dataset.addname); return true; }
      if (el.closest("#rail [data-appq]")) return true;
      if (el.closest("#rail [data-pickapp]")) {
        if (app && app.computerPickApp) app.computerPickApp().then((r) => { if (r && r.name) addApp(listOf(S.sub2), r.name); }).catch(() => {});
        return true;
      }
      if ((x = el.closest("#rail [data-heffort]"))) { if (!P.helper || P.helper.effort !== x.dataset.heffort || P.helper.model !== x.dataset.hfor) setHelper({ model: x.dataset.hfor, effort: x.dataset.heffort }); return true; }
      if ((x = el.closest("#rail [data-hmodel]"))) { if (!P.helper || P.helper.model !== x.dataset.hmodel) setHelper({ model: x.dataset.hmodel }); return true; }
      if ((x = el.closest("#rail [data-openperm]"))) { if (app && app.computerOpenSettings) app.computerOpenSettings(x.dataset.openperm).catch(() => {}); return true; }
      if (el.closest("#rail [data-perm]")) return true;
      if (el.closest("#rail [data-psave]")) { saveName(); return true; }
      if (el.closest("#rail [data-pname]")) return true;
      if (el.closest("#rail [data-pphoto]")) { const f = document.querySelector("#rail [data-pfile]"); if (f) f.click(); return true; }
      if (el.closest("#rail [data-prmphoto]")) { removePhoto(); return true; }
      if (el.closest("#rail [data-signout]")) {
        if (P.busy === "out") return true;
        P.busy = "out"; ctx.redraw();
        // (The app's sign-out, stage 2's account.js: the voice view then shows its sign-in card.)
        Promise.resolve(app && app.account && app.account.signOut ? app.account.signOut() : null).catch(() => null).then((r) => { P.busy = ""; if (r !== null && r !== undefined && !(r && r.error)) { P.prof = null; S.pin = ""; S.hov = ""; S.sub = ""; } ctx.redraw(); });
        return true;
      }
      if (el.closest("#rail [data-pdelgo]")) { deleteAccount(); return true; }
      if (el.closest("#rail [data-pdelno]")) { if (P.busy !== "del") { P.del = ""; P.err = ""; S.sub2 = ""; ctx.redraw(); } return true; }
      if (el.closest("#rail [data-pdel]")) return true;
      if (el.closest("#rail [data-pwipego]")) { wipe(); return true; }
      if (el.closest("#rail [data-pwipeno]")) { if (P.busy !== "wipe" && !P.wiped) { P.wipe = ""; P.err = ""; S.sub2 = ""; ctx.redraw(); } return true; }
      if (el.closest("#rail [data-pwipe]")) return true;
      if (el.closest("#rail [data-tfgo]")) { twoFactorGo(); return true; }
      if (el.closest("#rail [data-tfoff]")) { P.tfOff = true; P.err = ""; P.tfBoxes = Array(TF_N).fill(""); ctx.redraw(); focusBox(0); return true; }
      if (el.closest("#rail [data-tfno]")) { if (!P.busy) { P.tfOff = false; P.err = ""; P.tfBoxes = Array(TF_N).fill(""); ctx.redraw(); } return true; }
      if (el.closest("#rail [data-tfcb], #rail [data-tfkey]")) return true;
      if ((x = el.closest("#rail [data-theme]"))) { if (!P.look || P.look.theme !== x.dataset.theme) setLook({ theme: x.dataset.theme }); return true; }
      if ((x = el.closest("#rail [data-lang]"))) { if (!P.look || P.look.language !== x.dataset.lang) setLook({ language: x.dataset.lang }); return true; }
      if (el.closest("#rail .fbox")) return true; // (inside a box: nothing else)
      return false;
    }
    /** Light or Dark, or a language: shown at once, then as the app kept it (Coder's window changes at the same time). */
    async function setLook(o) {
      const was = P.look;
      P.look = { ...(P.look || {}), ...o };
      ctx.redraw();
      const r = app && app.setLook ? await app.setLook(o).catch(() => null) : null;
      P.look = r && r.theme && !r.error ? r : was;
      ctx.redraw();
    }
    async function setHelper(o) {
      const was = P.helper;
      P.helper = { ...(P.helper || {}), ...o };
      ctx.redraw();
      const r = app && app.setScreenHelper ? await app.setScreenHelper(o).catch(() => null) : null;
      P.helper = r && r.model && !r.error ? r : was;
      ctx.redraw();
    }
    function input(e) {
      const t = e.target;
      if (t.matches && t.matches("[data-appq]")) { P.q = t.value; const l = document.querySelector("#rail .plist"); if (l) { l.innerHTML = pickerRows(listOf(S.sub2)); l.scrollTop = 0; } return true; }
      if (t.matches && t.matches("[data-pname]")) { P.name = t.value; return true; }
      if (t.matches && t.matches("[data-tfcb]")) { const i = Number(t.dataset.tfcb); const v = t.value; P.tfBoxes[i] = ""; tfFill(i, v); return true; }
      if (t.matches && t.matches("[data-pdel]")) {
        P.del = t.value; if (P.err) { P.err = ""; const er = document.querySelector("#rail .delbox .err"); if (er) er.remove(); }
        const go = document.querySelector("#rail [data-pdelgo]"); if (go) go.disabled = P.busy === "del" || !delReady(P.del);
        return true;
      }
      if (t.matches && t.matches("[data-pwipe]")) {
        P.wipe = t.value; if (P.err) { P.err = ""; const er = document.querySelector("#rail .wipebox .err"); if (er) er.remove(); }
        const go = document.querySelector("#rail [data-pwipego]"); if (go) go.disabled = P.busy === "wipe" || P.wiped || !delReady(P.wipe);
        return true;
      }
      return false;
    }
    function change(e) { if (e.target.matches && e.target.matches("[data-pfile]")) { const f = e.target.files && e.target.files[0]; e.target.value = ""; setPhoto(f); return true; } return false; }
    function key(e) {
      const t = e.target;
      if (e.key === "Enter" && t.matches && t.matches("[data-pname]")) { e.preventDefault(); saveName(); return true; }
      if (e.key === "Enter" && t.matches && t.matches("[data-pdel]")) { e.preventDefault(); deleteAccount(); return true; }
      if (e.key === "Enter" && t.matches && t.matches("[data-pwipe]")) { e.preventDefault(); wipe(); return true; }
      if (t.matches && t.matches("[data-tfcb]")) {
        const i = Number(t.dataset.tfcb);
        if (e.key === "Enter") { e.preventDefault(); twoFactorGo(); return true; }
        if (e.key === "Backspace" && !t.value && i > 0) { e.preventDefault(); P.tfBoxes[i - 1] = ""; const pb = document.querySelector('#rail [data-tfcb="' + (i - 1) + '"]'); if (pb) pb.value = ""; focusBox(i - 1); return true; }
        if (e.key === "ArrowLeft") { e.preventDefault(); focusBox(i - 1); return true; }
        if (e.key === "ArrowRight") { e.preventDefault(); focusBox(i + 1); return true; }
      }
      if (e.key === "Enter" && t.matches && t.matches("[data-addname], [data-pickapp], [data-pphoto], [data-prmphoto], [data-theme], [data-lang]")) { e.preventDefault(); t.click(); return true; }
      return false;
    }
    /** The mouse wheel over an app row scrolls it left and right. */
    function wheel(e) {
      const s = e.target && e.target.closest && e.target.closest("#rail .strip");
      if (!s) return false;
      const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      s.scrollLeft += d; e.preventDefault();
      return true;
    }
    /** Closed (Esc, or another menu): the deeper boxes and the typing are forgotten. */
    function closed() { S.sub2 = ""; S.picker = false; P.q = ""; P.name = null; P.del = ""; P.wipe = ""; P.err = ""; P.tfBoxes = Array(TF_N).fill(""); P.tfOff = false; }
    const helper = () => (P.helper && Array.isArray(P.helper.models) && P.helper.models.length ? P.helper : null) || { model: "grok-4.7", effort: "medium", models: [{ id: "grok-4.7", name: "Grok 4.7", efforts: EFFORTS.map((e) => ({ id: e.id, name: e.name })) }] };
    return { helper, setHelper, panel, avatar, opened, shown, click, input, change, key, wheel, closed, loadScreen, loadProfile, loadLook, EFFORTS };
  }
  window.VoicePanels = { make, EFFORTS, PLAN, DEL_TEXT, WIPE_TEXT, delReady, keyGroups };
})();
