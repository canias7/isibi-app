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
  const DEFAULT_W = 420, DEFAULT_H = 400, MIN_W = 360, MIN_H = 240;
  /** Its default place: this far from the screen's right edge, and its bottom this far above the screen's bottom (above the
   *  voice view's "Talking in" and the chat's model, effort and mode, which sit about 200 px up). */
  const RIGHT_GAP = 24, BOTTOM_GAP = 260;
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
  /** The default place on a screen's work area: bottom right, above the voice view's bottom-right controls. */
  function defaultBounds(area) {
    const a = area || { x: 0, y: 0, width: 1280, height: 800 };
    return keepInside({ x: a.x + a.width - RIGHT_GAP - DEFAULT_W, y: a.y + a.height - BOTTOM_GAP - DEFAULT_H, width: DEFAULT_W, height: DEFAULT_H }, a);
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
    return on ? keepInside(r, on) : defaultBounds(list[0]);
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
   * KEEPING THE VOICE VIEW'S MIDDLE CLEAR OF CODER'S WINDOW (owner-approved fix, 2026-12-20): the transcript (and the greeting)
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
  const FOLLOW_TRIES = 20;
  function makeChatFollow({ live = () => false, show = async () => null } = {}) {
    let pending = "", tries = 0, busy = false;
    const go = (chat) => {
      busy = true;
      return Promise.resolve().then(() => show(chat)).catch(() => null).then((r) => {
        busy = false;
        if (r && r.ok) { if (pending === chat) { pending = ""; tries = 0; } return true; }
        if (!pending) { pending = chat; tries = 0; }
        return false;
      });
    };
    return {
      /** The voice's chat changed to `chat`: shown now when Coder's page is up, else kept. → a promise of whether it showed. */
      follow(chat) {
        const id = String(chat || "");
        if (!id) return Promise.resolve(false);
        pending = id; tries = 0;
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

  /** What the voice hears when it needs Coder while Coder is off. */
  const CODER_OFF = "Coder is off. Ask the person if they want it opened.";

  return { BAR_H, DEFAULT_W, DEFAULT_H, MIN_W, MIN_H, RIGHT_GAP, BOTTOM_GAP, LOGO, CLICK_PX, keepInside, keepOnScreen, defaultBounds, coderBounds, logoAt, windowAtLogo, clampLogo, isClick, STATES, next, logoView, CODER_OFF, CLEAR_GAP, CLEAR_EDGE, CLEAR_MIN_W, clearOf, clearPlace, eyeToggle, FOLLOW_TRIES, makeChatFollow };
});
