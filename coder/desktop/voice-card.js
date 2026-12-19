// THE SIGN-IN CARD IN THE VOICE VIEW (owner-approved mock-ups, 2026-12-19: "Welcome to Go Farther", "Check your email";
// voice first, stage 2). A dark card in the middle of the screen while signed out: Continue with Google, Continue with GitHub,
// or an email and then the 6-digit code we email it ("Send a new code", "Use another email"). Google and GitHub open in the
// computer's browser; the card waits ("Waiting for your browser…", Cancel) until the browser hands the sign-in back to the app.
// Every step is done by the main process (voice-preload.js `account`, account.js); this page never holds a token.
// The rules with no screen are in voice-signin.js; voice-overlay.js shows and hides the card (window.VoiceCard).
(function () {
  "use strict";
  const SI = window.VoiceSignin;
  const app = window.voiceApp || null;
  const acc = app && app.account ? app.account : null;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const LOGO = '<svg viewBox="0 0 100 100" width="26" height="26" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M30 34L14 50l16 16"/><path d="M42 70l16-40"/><path d="M66 70h20"/></svg>';
  const ICON = {
    google: '<svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>',
    github: '<svg width="16" height="16" viewBox="0 0 16 16" fill="#fff" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>',
  };
  const N = SI.CODE_LEN;
  const C = { step: "start", email: "", boxes: Array(N).fill(""), busy: false, err: "", ok: "", provider: "", shown: false, note: "", trust: true };

  function card() {
    let el = $("sicard");
    if (!el) { el = document.createElement("div"); el.id = "sicard"; el.className = "sicard"; el.setAttribute("data-hit", ""); el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Sign in to Go Farther"); el.hidden = true; document.body.appendChild(el); }
    return el;
  }
  const msg = () => (C.err ? '<p class="err" role="alert">' + esc(C.err) + "</p>" : C.ok ? '<p class="err ok" role="status">' + esc(C.ok) + "</p>" : '<p class="err" role="alert"></p>');
  const head = (h, sub) => '<div class="lg">' + LOGO + "</div><h1>" + esc(h) + '</h1><p class="sub">' + sub + "</p>";
  function html() {
    const dis = C.busy ? " disabled" : "";
    const boxes = C.boxes.map((d, i) => '<input class="cb" data-cb="' + i + '" inputmode="numeric" autocomplete="' + (i ? "off" : "one-time-code") + '" maxlength="' + N + '" aria-label="Digit ' + (i + 1) + ' of ' + N + '" value="' + esc(d) + '"' + dis + ">").join("");
    // TWO-FACTOR (owner-approved mock-up p1, 2026-12-19): the authenticator app's six digits (sent on the sixth, pasting works),
    // "Trust this computer for 30 days" (a switch, on), Verify, "Cancel and sign out", and "Lost your phone? Contact us".
    if (C.step === "mfa") {
      return head("Two-factor authentication", "Enter the 6-digit code from your authenticator app.") +
        '<form data-si-form="mfa" novalidate><div class="code">' + boxes + "</div>" + msg() +
        '<div class="tr"><span id="siTrustL">Trust this computer for 30 days</span><span class="sw' + (C.trust ? " on" : "") + '" role="switch" tabindex="0" aria-checked="' + C.trust + '" aria-labelledby="siTrustL" data-si-trust></span></div>' +
        '<button type="submit" class="bt pr" data-si-go' + dis + ">" + (C.busy ? "One moment\u2026" : "Verify") + "</button></form>" +
        '<button type="button" class="bt" data-si="mfacancel"' + dis + ">Cancel and sign out</button>" +
        '<p class="lost">Lost your phone? <a href="#" data-si-legal="contact">Contact us</a></p>';
    }
    if (C.step === "code") {
      return head("Check your email", "We sent a 6-digit code to " + esc(C.email)) +
        '<form data-si-form="code" novalidate><div class="code">' + boxes + "</div>" + msg() +
        '<button type="submit" class="bt pr" data-si-go' + dis + ">" + (C.busy ? "One moment\u2026" : "Sign in") + "</button></form>" +
        '<div class="lk"><button type="button" data-si="resend"' + dis + '>Send a new code</button><button type="button" data-si="another"' + dis + ">Use another email</button></div>";
    }
    if (C.step === "waiting") {
      const name = SI.PROVIDER_NAMES[C.provider] || "your account";
      return head("Waiting for your browser\u2026", "Finish signing in with " + esc(name) + " in your browser. Go Farther opens when you're done.") +
        '<button type="button" class="bt" data-si="cancel">Cancel</button>';
    }
    return head("Welcome to Go Farther", "Sign in to start talking.") + (C.note ? '<p class="gone" role="status">' + esc(C.note) + "</p>" : "") +
      SI.PROVIDERS.map((p) => '<button type="button" class="bt" data-si-prov="' + p + '"' + dis + ">" + ICON[p] + "Continue with " + esc(SI.PROVIDER_NAMES[p]) + "</button>").join("") +
      '<div class="or">or</div><form data-si-form="email" novalidate><input class="in" id="siMail" type="email" autocomplete="email" spellcheck="false" placeholder="you@example.com" aria-label="Email" value="' + esc(C.email) + '"' + dis + ">" + msg() +
      '<button type="submit" class="bt pr" data-si-go' + dis + ">" + (C.busy ? "One moment\u2026" : "Continue with email") + "</button></form>" +
      '<p class="fine">We\'ll email you a code. By continuing, you agree to the <a href="#" data-si-legal="terms">Terms</a> and <a href="#" data-si-legal="privacy">Privacy Policy</a>.</p>';
  }
  function render(focus) {
    const el = card();
    el.dataset.step = C.step;
    el.innerHTML = html();
    const f = focus === undefined ? (C.step === "code" || C.step === "mfa" ? "box" : C.step === "start" ? "mail" : "") : focus;
    if (f === "mail" && $("siMail")) $("siMail").focus();
    if (f === "box") { const i = C.boxes.findIndex((d) => !d); const b = el.querySelector('[data-cb="' + (i < 0 ? N - 1 : i) + '"]'); if (b) b.focus(); }
  }
  /** Only the message line changes (the boxes and the email keep their focus). */
  function say(err, ok) { C.err = err || ""; C.ok = ok || ""; const p = card().querySelector(".err"); if (p) { p.textContent = C.err || C.ok; p.className = "err" + (C.ok && !C.err ? " ok" : ""); p.setAttribute("role", C.err ? "alert" : "status"); } }
  const go = (event) => { C.step = SI.next(C.step, event); };

  async function sendEmail() {
    const typed = $("siMail") ? $("siMail").value : C.email;
    C.email = String(typed || "").trim();
    const e = SI.cleanEmail(C.email);
    if (!e) { say("Enter a valid email."); if ($("siMail")) $("siMail").focus(); return; }
    C.busy = true; C.err = ""; C.ok = ""; render(null);
    const r = acc ? await acc.sendCode(e).catch(() => null) : null;
    C.busy = false;
    if (r && r.ok) { C.email = r.email || e; C.boxes = Array(N).fill(""); go("sent"); render(); return; }
    C.err = (r && r.error) || "Something went wrong. Try again."; render("mail");
  }
  /** Two-factor: the six digits (and the switch) → signed in; a wrong code clears the boxes and says so plainly. */
  async function sendMfa() {
    if (C.busy) return;
    const code = SI.codeOf(C.boxes);
    if (code.length !== N) { say("Enter the 6-digit code from your authenticator app."); render("box"); return; }
    C.busy = true; C.err = ""; C.ok = ""; render(null);
    const r = acc && acc.mfaVerify ? await acc.mfaVerify(code, C.trust).catch(() => null) : null;
    C.busy = false;
    if (r && r.ok) return; // (the app says signed in: the card goes, the voice greets, Coder opens)
    C.boxes = Array(N).fill("");
    if (r && r.restart) go("restart");
    C.err = (r && r.error) || "Something went wrong. Try again."; render();
  }
  async function sendCode() {
    if (C.busy) return;
    if (C.step === "mfa") return sendMfa();
    const code = SI.codeOf(C.boxes);
    if (code.length !== N) { say("Enter the 6-digit code from the email."); render("box"); return; }
    C.busy = true; C.err = ""; C.ok = ""; render(null);
    const r = acc ? await acc.verify(code).catch(() => null) : null;
    C.busy = false;
    // (Two-factor is on for this account: its step, on the same card.)
    if (r && r.ok && r.mfa) { C.boxes = Array(N).fill(""); go("twofactor"); render(); return; }
    if (r && r.ok) return; // (the app says signed in: voice-overlay.js hides the card)
    C.boxes = Array(N).fill("");
    // (The code's ticket ran out, or too many tries: back to the email, said plainly.)
    if (r && r.restart) go("restart");
    C.err = (r && r.error) || "Something went wrong. Try again."; render();
  }
  async function resend() {
    C.busy = true; C.err = ""; C.ok = ""; render(null);
    const r = acc ? await acc.resend().catch(() => null) : null;
    C.busy = false; C.boxes = Array(N).fill("");
    if (r && r.ok) { go("sent"); C.ok = "We sent a new code."; } else C.err = (r && r.error) || "Something went wrong. Try again.";
    render();
  }
  async function provider(p) {
    C.err = ""; C.ok = "";
    const r = acc ? await acc.oauth(p).catch(() => null) : null;
    if (r && r.waiting) { C.provider = p; go("browser"); render(); return; }
    C.err = (r && r.error) || "Something went wrong. Try again."; render();
  }
  /** The six boxes after typing or pasting `text` into box `at`; full, the code goes at once. */
  function fill(at, text) {
    const f = SI.fillBoxes(C.boxes, at, text);
    C.boxes = f.boxes;
    const el = card();
    for (let i = 0; i < N; i++) { const b = el.querySelector('[data-cb="' + i + '"]'); if (b && b.value !== C.boxes[i]) b.value = C.boxes[i]; }
    const nb = el.querySelector('[data-cb="' + f.next + '"]'); if (nb) nb.focus();
    if (C.err && !C.busy) say("");
    if (f.full) sendCode();
  }

  document.addEventListener("submit", (e) => {
    const f = e.target && e.target.closest && e.target.closest("#sicard [data-si-form]");
    if (!f) return;
    e.preventDefault();
    if (C.busy) return;
    if (f.dataset.siForm === "email") sendEmail(); else if (f.dataset.siForm === "mfa") sendMfa(); else sendCode();
  });
  document.addEventListener("click", (e) => {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t || !t.closest("#sicard")) return;
    const legal = t.closest("[data-si-legal]");
    if (legal) { e.preventDefault(); if (acc) acc.legal(legal.dataset.siLegal); return; }
    if (C.busy) return;
    if (t.closest("[data-si-trust]")) { flipTrust(); return; }
    const pv = t.closest("[data-si-prov]");
    if (pv) { provider(pv.dataset.siProv); return; }
    const a = t.closest("[data-si]");
    if (!a) return;
    const what = a.dataset.si;
    if (what === "resend") resend();
    else if (what === "another") { if (acc) acc.back().catch(() => null); go("another"); C.err = ""; C.ok = ""; C.boxes = Array(N).fill(""); render(); }
    else if (what === "cancel") { if (acc) acc.cancel().catch(() => null); go("cancel"); C.err = ""; render(); }
    else if (what === "mfacancel") { C.busy = true; render(null); Promise.resolve(acc && acc.mfaCancel ? acc.mfaCancel() : null).catch(() => null).then(() => { C.busy = false; C.step = "start"; C.boxes = Array(N).fill(""); C.err = ""; C.ok = ""; render(); }); }
  });
  document.addEventListener("input", (e) => {
    const b = e.target && e.target.matches && e.target.matches("#sicard [data-cb]") ? e.target : null;
    if (b) { const i = Number(b.dataset.cb); const typed = b.value; C.boxes[i] = ""; fill(i, typed); return; }
    if (e.target && e.target.id === "siMail") { C.email = e.target.value; if (C.err) say(""); }
  });
  document.addEventListener("keydown", (e) => {
    const b = e.target && e.target.matches && e.target.matches("#sicard [data-cb]") ? e.target : null;
    if (!b) return;
    const i = Number(b.dataset.cb), el = card();
    const to = (j) => { const x = el.querySelector('[data-cb="' + Math.max(0, Math.min(N - 1, j)) + '"]'); if (x) { x.focus(); x.select(); } };
    if (e.key === "Backspace" && !b.value && i > 0) { e.preventDefault(); C.boxes[i - 1] = ""; el.querySelector('[data-cb="' + (i - 1) + '"]').value = ""; to(i - 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); to(i - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); to(i + 1); }
    else if (e.key === "Enter") { e.preventDefault(); sendCode(); }
  });
  /** The trust switch: on by default; Space or Enter flips it too. */
  function flipTrust() { C.trust = !C.trust; const sw = card().querySelector("[data-si-trust]"); if (sw) { sw.classList.toggle("on", C.trust); sw.setAttribute("aria-checked", String(C.trust)); } }
  document.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && e.target && e.target.matches && e.target.matches("#sicard [data-si-trust]")) { e.preventDefault(); if (!C.busy) flipTrust(); } });
  document.addEventListener("paste", (e) => {
    const b = e.target && e.target.matches && e.target.matches("#sicard [data-cb]") ? e.target : null;
    if (!b) return;
    e.preventDefault();
    const text = (e.clipboardData && e.clipboardData.getData("text")) || "";
    const d = SI.digitsOf(text);
    if (!d) return;
    fill(d.length >= N ? 0 : Number(b.dataset.cb), d);
  });
  // (A box that gets the focus has its digit selected, so typing replaces it.)
  document.addEventListener("focusin", (e) => { if (e.target && e.target.matches && e.target.matches("#sicard [data-cb]")) { try { e.target.select(); } catch (er) { /* fine */ } } });
  // (Typing in the card: the voice view takes the keyboard when the card is pressed.)
  document.addEventListener("pointerdown", (e) => { if (acc && e.target && e.target.closest && e.target.closest("#sicard")) acc.focus(); });

  window.VoiceCard = {
    C,
    /** Signed out: the card, from its first step (kept as it is when it was already up). */
    show(view) {
      const el = card();
      const mfa = !!(view && view.mfa);
      if (!C.shown) { C.shown = true; C.step = mfa ? "mfa" : "start"; C.busy = false; C.err = ""; C.ok = ""; C.boxes = Array(N).fill(""); C.trust = true; render(); }
      // (Two-factor needed (signed in by the browser, or asked again later): its step; no longer needed: back to the start.)
      else if (mfa && C.step !== "mfa") { C.step = "mfa"; C.busy = false; C.err = ""; C.ok = ""; C.boxes = Array(N).fill(""); C.trust = true; render(); }
      else if (!mfa && C.step === "mfa" && !C.busy) { C.step = "start"; C.err = ""; C.ok = ""; C.boxes = Array(N).fill(""); render(); }
      el.hidden = false;
    },
    hide() { C.shown = false; C.note = ""; C.busy = false; go("signedin"); const el = card(); el.hidden = true; el.innerHTML = ""; },
    /** One quiet line under the card's buttons, e.g. "Your account was deleted." (2026-12-19). */
    note(text) { const el = card(); if (!C.shown) this.show(); C.step = "start"; C.busy = false; C.err = ""; C.ok = ""; C.note = String(text || ""); render(); el.hidden = false; },
    /** The browser's sign-in didn't finish: back to the first step, said plainly. */
    failed(err) { if (!C.shown) return; go("failed"); C.busy = false; C.err = String(err || "Sign-in didn't finish. Try again."); C.ok = ""; render(); },
  };
})();
