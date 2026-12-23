// CODER, A WINDOW INSIDE THE VOICE VIEW (owner, 2026-12-19: "the desktop app becomes voice first"). Go Farther opens into the
// voice view; Coder (gofarther.dev) is a small window in it, bottom right, with its own thin bar drawn by the app: "Coder", and
// – □ ✕. – hides it while Coder keeps working (its logo stays, soft green glow); ✕ stops Coder (the logo stays, soft light red
// glow); a click on the logo opens it again where the logo is. The logo can be dragged anywhere; a press without moving is a
// click.
// The rules with no screen, loaded twice: by the main process and the tests (require), and by the voice overlay (voice.html, as
// a plain script: window.CoderWindow).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CoderWindow = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /** The app's own bar on top of the page. */
  const BAR_H = 32;
  /** The default size (owner: small, bottom right) and the least size. (Taller by default since 2026-12-20, 400 from 320: at
   *  320 the new-chat screen's message box was cut off at the bottom; the page now also keeps its box whole down to the least
   *  size, coder.css "THE NEW-CHAT SCREEN IN A SHORT WINDOW".) */
  const DEFAULT_W = 420, DEFAULT_H = 400, MIN_W = 384, MIN_H = 240;
  // (The least width went from 360 to 384 on 2026-12-20, with the zoom below: at half size 384 points are 768 page pixels, wide
  //  enough for the page's desktop layout, which starts at 761.)
  /** Its default place: this far from the screen's right edge, and its bottom this far above the screen's bottom (above the
   *  voice view's "Talking in" and the chat's model, effort and mode, which sit about 200 px up). */
  const RIGHT_GAP = 24, BOTTOM_GAP = 300;
  /** CLEAR OF THE VOICE VIEW'S BOTTOM CONTROLS (owner-approved fix, 2026-12-20: "the coder square should be up a little more, so
   *  the model effort dont collide"). The voice view covers the whole screen (its bounds, Dock and taskbar included: voice.js),
   *  and its bottom controls sit at fixed heights from the screen's bottom (voice.html): the "Talking in" chip, the highest of
   *  them, has its top CONTROLS_TOP above it (.cp bottom 168 + its 34 px pill); the wave, the microphone and the Grok / Medium /
   *  Manual chips sit below that. Coder's window keeps its bottom at least CONTROLS_GAP above that line. (A test measures the
   *  real chip against CONTROLS_TOP, so the two can't drift apart.) TOP_GAP: the least room left above the window when a short
   *  screen makes it lower than its default size. */
  const CONTROLS_TOP = 202, CONTROLS_GAP = 24, TOP_GAP = 8;
  /** The logo's size (a black rounded square). */
  const LOGO = 48;
  /** A press that moves less than this is a click, not a drag. */
  const CLICK_PX = 4;

  const num = (v) => (Number.isFinite(v) ? Math.round(v) : NaN);
  const areasOf = (areas) => (Array.isArray(areas) ? areas.filter((a) => a && a.width > 0 && a.height > 0) : []);

  /** `r` moved (and shrunk if needed) to sit wholly inside `area`. */
  function keepInside(r, area) {
    const width = Math.max(1, Math.min(r.width, area.width)), height = Math.max(1, Math.min(r.height, area.height));
    const x = Math.max(area.x, Math.min(area.x + area.width - width, r.x)), y = Math.max(area.y, Math.min(area.y + area.height - height, r.y));
    return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
  }
  /** The screen (work area) holding most of `r`'s centre, or the first. */
  function areaFor(r, areas) {
    const list = areasOf(areas);
    if (!list.length) return null;
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    return list.find((a) => cx >= a.x && cx < a.x + a.width && cy >= a.y && cy < a.y + a.height) || list[0];
  }
  /** Kept on a screen. */
  function keepOnScreen(r, areas) {
    const a = areaFor(r, areas);
    return a ? keepInside(r, a) : { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
  }
  /** The lowest a window's bottom may come on the screen with work area `a` (its `screen`: the whole screen's bounds, where the
   *  voice view's controls are measured from; the work area itself when not given): CONTROLS_GAP above the "Talking in" chip. */
  function controlsLine(a) {
    const sc = a && a.screen && a.screen.height > 0 ? a.screen : a;
    return Math.round(Math.min(a.y + a.height, sc.y + sc.height - CONTROLS_TOP - CONTROLS_GAP));
  }
  /** `r` (already on work area `a`) with its bottom no lower than `line`: moved up just enough; then, if the screen is too short,
   *  made shorter (never under MIN_H, past which it may still reach the controls, the least bad place). */
  function aboveLine(r, a, line) {
    if (r.y + r.height <= line) return r;
    const top = a.y + TOP_GAP;
    let height = r.height, y = line - height;
    if (y < top) { height = Math.max(MIN_H, Math.min(r.height, line - top)); y = Math.max(a.y, line - height); }
    return keepInside({ x: r.x, y, width: r.width, height }, a);
  }
  /** The default place on a screen's work area: bottom right, BOTTOM_GAP above the work area's bottom and never less than
   *  CONTROLS_GAP above the voice view's bottom controls (controlsLine); on a short screen, higher and then shorter. */
  function defaultBounds(area) {
    const a = area || { x: 0, y: 0, width: 1280, height: 800 };
    const line = controlsLine(a), want = Math.min(a.y + a.height - BOTTOM_GAP, line);
    const r = keepInside({ x: a.x + a.width - RIGHT_GAP - DEFAULT_W, y: Math.max(a.y + TOP_GAP, want - DEFAULT_H), width: DEFAULT_W, height: DEFAULT_H }, a);
    return aboveLine(r, a, line);
  }
  /**
   * Coder's window after a restart: the saved place and size `st` ({ x, y, width, height }) when it is sane and on a screen
   * (kept wholly on it), else the default. `areas`: each screen's work area, the main screen first.
   */
  function coderBounds(st, areas) {
    const s = st && typeof st === "object" ? st : {};
    const list = areasOf(areas);
    const r = { x: num(s.x), y: num(s.y), width: num(s.width), height: num(s.height) };
    if (!(r.width >= MIN_W && r.height >= MIN_H && Number.isFinite(r.x) && Number.isFinite(r.y))) return defaultBounds(list[0]);
    const on = list.find((a) => r.x + 100 > a.x && r.x < a.x + a.width && r.y >= a.y - 10 && r.y + 50 < a.y + a.height);
    // (A saved place that comes down into the voice view's bottom controls, after a change of screen size, or one saved before
    //  this rule, is moved up just enough. Only here, when Coder's window is made: a place the person drags it to, or opens it
    //  at from the logo, is theirs for as long as the app runs.)
    return on ? aboveLine(keepInside(r, on), on, controlsLine(on)) : defaultBounds(list[0]);
  }
  /** Where the logo shows for a window: at the window's bottom-right corner (screen points). */
  function logoAt(b) { return { x: Math.round(b.x + b.width - LOGO), y: Math.round(b.y + b.height - LOGO) }; }
  /** The window opened again from the logo at `logo` (screen points): its bottom-right corner on the logo's, its size kept, on a screen. */
  function windowAtLogo(logo, size, areas) {
    const w = Math.max(MIN_W, num(size && size.width) || DEFAULT_W), h = Math.max(MIN_H, num(size && size.height) || DEFAULT_H);
    return keepOnScreen({ x: logo.x + LOGO - w, y: logo.y + LOGO - h, width: w, height: h }, areas);
  }
  /** A logo place kept wholly inside a box of `w`×`h` (the voice view). */
  function clampLogo(p, w, h) { return { x: Math.max(4, Math.min(w - LOGO - 4, Math.round(p.x))), y: Math.max(4, Math.min(h - LOGO - 4, Math.round(p.y))) }; }
  /** A press from `a` to `b` that moved less than CLICK_PX is a click. */
  function isClick(a, b) { return Math.hypot((b.x || 0) - (a.x || 0), (b.y || 0) - (a.y || 0)) < CLICK_PX; }

  /**
   * Coder's state: "open" (the window shows), "min" (– : hidden, Coder keeps working) or "off" (✕ : stopped, the window gone).
   * `next(state, action)` for "minimize", "close" and "open"; a minimized Coder closed is off; anything opened is open.
   */
  const STATES = ["open", "min", "off"];
  function next(state, action) {
    const s = STATES.includes(state) ? state : "open";
    if (action === "open") return "open";
    if (action === "minimize") return s === "open" ? "min" : s;
    if (action === "close") return "off";
    return s;
  }
  /** The logo as the voice view shows it: none while Coder's window is open; a green glow while it runs hidden; red when off. */
  function logoView(state) { return state === "min" ? { show: true, glow: "green" } : state === "off" ? { show: true, glow: "red" } : { show: false, glow: "" }; }

  /**
   * KEEPING THE VOICE VIEW'S MIDDLE CLEAR OF CODER'S WINDOW (owner-approved fix, 2026-12-20): the transcript
   * sits in the middle of the voice view; Coder's window, a separate window above it, covered the person's lines on the right.
   * `box`: the element's own place ({ x, y, width, height }, voice-view points); `coder`: Coder's window there, or null when it
   * is closed or hidden; `viewW`: the voice view's width. → null when they don't meet (nothing to change), else { left, width }:
   * the box moved, then narrowed, to end `gap` before Coder's window (or start after it), never nearer the view's sides than
   * `edge` (the left menu), and never narrower than `minW` (past that it may still meet, the least bad place).
   */
  const CLEAR_GAP = 16, CLEAR_EDGE = 96, CLEAR_MIN_W = 280;
  function clearOf(box, coder, viewW, o = {}) {
    if (!box || !coder || !(box.width > 0) || !(coder.width > 0) || !(coder.height > 0)) return null;
    const gap = o.gap ?? CLEAR_GAP, edge = o.edge ?? CLEAR_EDGE, minW = Math.min(o.minW ?? CLEAR_MIN_W, box.width);
    const W = Number.isFinite(viewW) && viewW > 0 ? viewW : box.x + box.width + edge;
    const meetsY = box.y < coder.y + coder.height && coder.y < box.y + box.height;
    const meetsX = box.x < coder.x + coder.width + gap && coder.x - gap < box.x + box.width;
    if (!meetsY || !meetsX) return null;
    const onRight = coder.x + coder.width / 2 >= box.x + box.width / 2;
    let left, right;
    if (onRight) {
      right = Math.min(box.x + box.width, coder.x - gap);
      left = Math.max(edge, right - box.width);
      if (right - left < minW) { left = Math.max(4, right - minW); right = left + minW; }
    } else {
      left = Math.max(box.x, coder.x + coder.width + gap);
      right = Math.min(W - edge, left + box.width);
      if (right - left < minW) { right = Math.min(W - 4, left + minW); left = right - minW; }
    }
    return { left: Math.round(left), width: Math.round(right - left) };
  }

  /**
   * CODER'S WINDOW FOLLOWS THE VOICE'S CHAT (owner-approved 2026-12-20): when the voice starts a chat or "Talking in" changes,
   * Coder's page goes to that chat, so the person can watch it live. `live()`: Coder's page is up (open or minimized: the page
   * changes chat and the window stays as it is, never brought up). `show(chat)` → a promise of the page's answer ({ ok }).
   * While Coder is off (✕) nothing opens: the chat is kept, and shown when the page is up again (`ready()`, on the page's next
   * news), so the logo's click opens Coder on it. A kept chat is tried at most FOLLOW_TRIES times.
   */
  // (`at`: when the person asked. The page says no, `moved`, when they opened another chat themself since: a kept chat, shown late,
  //  took them out of the one they had just opened. 2026-12-22.)
  const FOLLOW_TRIES = 20;
  function makeChatFollow({ live = () => false, show = async () => null } = {}) {
    let pending = "", tries = 0, busy = false, asked = 0;
    const go = (chat) => {
      busy = true;
      return Promise.resolve().then(() => show(chat, asked)).catch(() => null).then((r) => {
        busy = false;
        if (r && r.ok) { if (pending === chat) { pending = ""; tries = 0; } return true; }
        if (!pending) { pending = chat; tries = 0; }
        return false;
      });
    };
    return {
      /** The voice's chat changed to `chat`: shown now when Coder's page is up, else kept. → a promise of whether it showed. */
      follow(chat, at = Date.now()) {
        const id = String(chat || "");
        if (!id) return Promise.resolve(false);
        pending = id; tries = 0; asked = at;
        if (!live()) return Promise.resolve(false);
        return go(id);
      },
      /** Coder's page has news (it is up): a kept chat is shown now. */
      ready() {
        if (!pending || busy || !live()) return Promise.resolve(false);
        if (++tries > FOLLOW_TRIES) { pending = ""; tries = 0; return Promise.resolve(false); }
        return go(pending);
      },
      pending: () => pending,
    };
  }
  /**
   * THE MENU AND ITS PANELS KEPT CLEAR OF CODER'S WINDOW (owner-approved fix, 2026-12-20): Coder's window sits above the voice
   * view, so a menu or panel under it can't be seen or used. `box`: its place ({ x, y, width, height }); `coder`: Coder's window
   * (null when hidden or off: no constraint); `view`: { width, height } of the voice view, and optionally `top` and `bottom`, the
   * band the box must stay in. → null when they don't meet (keep it), else { x, y }: the nearest place, moved the least, that is
   * `gap` clear of Coder's window (left or right of it, above or below it, or a corner) and inside the view. Nowhere clear: the
   * place inside the view that overlaps it least.
   */
  function meets(a, c, gap) { return a.x < c.x + c.width + gap && c.x - gap < a.x + a.width && a.y < c.y + c.height + gap && c.y - gap < a.y + a.height; }
  function clearPlace(box, coder, view, o = {}) {
    if (!box || !coder || !(coder.width > 0) || !(coder.height > 0) || !view) return null;
    const gap = o.gap ?? CLEAR_GAP, m = o.margin ?? 4;
    if (!meets(box, coder, gap)) return null;
    const top = Number.isFinite(view.top) ? view.top : m, bottom = Number.isFinite(view.bottom) ? view.bottom : view.height - m;
    const cx = (x) => Math.max(m, Math.min(view.width - m - box.width, x)), cy = (y) => Math.max(top, Math.min(bottom - box.height, y));
    const xs = [box.x, coder.x - gap - box.width, coder.x + coder.width + gap], ys = [box.y, coder.y - gap - box.height, coder.y + coder.height + gap];
    let best = null, least = null;
    for (const x0 of xs) for (const y0 of ys) {
      const p = { x: Math.round(cx(x0)), y: Math.round(cy(y0)) };
      const d = Math.hypot(p.x - box.x, p.y - box.y);
      const r = { ...p, width: box.width, height: box.height };
      if (!meets(r, coder, gap - 1)) { if (!best || d < best.d) best = { ...p, d }; continue; }
      const ov = Math.max(0, Math.min(r.x + r.width, coder.x + coder.width) - Math.max(r.x, coder.x)) * Math.max(0, Math.min(r.y + r.height, coder.y + coder.height) - Math.max(r.y, coder.y));
      if (!least || ov < least.ov || (ov === least.ov && d < least.d)) least = { ...p, d, ov };
    }
    const w = best || least;
    return { x: w.x, y: w.y };
  }

  /**
   * THE EYE HIDES CODER'S WINDOW TOO (owner-approved fix, 2026-12-20): "Hide the controls" hides everything but the eye, Coder's
   * window included, as – does (Coder keeps working). Showing the controls brings it back only if the eye hid it: a Coder
   * already hidden or off stays so. `hide`: the eye's new state; `state`: Coder's ("open", "min", "off"); `byEye`: the eye hid
   * it. → { action: "minimize" | "open" | "", byEye }.
   */
  function eyeToggle(hide, state, byEye) {
    if (hide) return state === "open" ? { action: "minimize", byEye: true } : { action: "", byEye: false };
    return byEye && state === "min" ? { action: "open", byEye: false } : { action: "", byEye: false };
  }

  /**
   * CODER ZOOMED OUT IN ITS SMALL WINDOW (owner-approved, 2026-12-20: "50 is fine, that way when its working user can see it").
   * The page is the same desktop Coder at every size, only smaller: its zoom follows the window's width, half size (0.5) at the
   * default 420 and below, rising evenly to full size (1.0) at 1100 and wider, and 1.0 when maximized. The page then sees a
   * width of `width / zoom`, at least 768 page pixels (the least width, 384, at half size), so it keeps its sidebar. (Electron's
   * own zoom, not CSS zoom: the page's media queries see the wider width.)
   * The person can make it bigger or smaller (Ctrl/Cmd +, Ctrl/Cmd −, back with Ctrl/Cmd 0): a step of 0.1 added to the
   * automatic zoom at every size, kept with the window's place (`zoomOffset`).
   */
  const ZOOM_MIN = 0.5, ZOOM_MAX = 2, ZOOM_FULL_W = 1100, ZOOM_STEP = 0.1;
  const r2 = (v) => Math.round(v * 100) / 100;
  const clampZoom = (z) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
  /** The automatic zoom for a window `width` points wide (its content). */
  function autoZoom(width, maximized) {
    if (maximized) return 1;
    const w = Number(width);
    if (!Number.isFinite(w) || w <= DEFAULT_W) return ZOOM_MIN;
    if (w >= ZOOM_FULL_W) return 1;
    return r2(ZOOM_MIN + (1 - ZOOM_MIN) * (w - DEFAULT_W) / (ZOOM_FULL_W - DEFAULT_W));
  }
  /** A saved offset made sane (a number of steps, at most ±1.5). */
  function zoomOffsetOf(v) { const n = Number(v); return Number.isFinite(n) ? r2(Math.max(-1.5, Math.min(1.5, n))) : 0; }
  /** The page's zoom: the automatic one plus the person's offset, never under 0.5 nor over 2. */
  function pageZoom(width, offset, maximized) { return r2(clampZoom(autoZoom(width, maximized) + zoomOffsetOf(offset))); }
  /**
   * The zoom key in a keyboard event (Electron's `input`, from before-input-event): "in", "out", "reset" or "". The Mac's Cmd,
   * Ctrl elsewhere; + is also = (the same key without Shift) and the number pad's.
   */
  function zoomKey(input, mac) {
    const i = input || {};
    if (i.type !== "keyDown" || i.alt || !(mac ? i.meta && !i.control : i.control && !i.meta)) return "";
    const k = String(i.key || ""), c = String(i.code || "");
    if (k === "+" || k === "=" || c === "NumpadAdd") return "in";
    if (k === "-" || k === "_" || c === "NumpadSubtract") return "out";
    if ((k === "0" || c === "Digit0" || c === "Numpad0") && !i.shift) return "reset";
    return "";
  }
  /**
   * The offset after the person's zoom `action` ("in", "out", "reset") at this size: one step, stopping where the zoom stops
   * (so a step back from the edge always changes it).
   */
  function zoomAfter(offset, action, width, maximized) {
    const off = zoomOffsetOf(offset);
    if (action === "reset") return 0;
    if (action !== "in" && action !== "out") return off;
    const a = autoZoom(width, maximized);
    const want = clampZoom(r2(clampZoom(a + off) + (action === "in" ? ZOOM_STEP : -ZOOM_STEP)));
    return zoomOffsetOf(want - a);
  }

  /** What the voice hears when it needs Coder while Coder is off. */
  const CODER_OFF = "Coder is off. Ask the person if they want it opened.";

  return { BAR_H, DEFAULT_W, DEFAULT_H, MIN_W, MIN_H, RIGHT_GAP, BOTTOM_GAP, CONTROLS_TOP, CONTROLS_GAP, TOP_GAP, controlsLine, aboveLine, LOGO, CLICK_PX, keepInside, keepOnScreen, defaultBounds, coderBounds, logoAt, windowAtLogo, clampLogo, isClick, STATES, next, logoView, CODER_OFF, CLEAR_GAP, CLEAR_EDGE, CLEAR_MIN_W, clearOf, clearPlace, eyeToggle, FOLLOW_TRIES, makeChatFollow, ZOOM_MIN, ZOOM_MAX, ZOOM_FULL_W, ZOOM_STEP, autoZoom, zoomOffsetOf, pageZoom, zoomKey, zoomAfter };
});
