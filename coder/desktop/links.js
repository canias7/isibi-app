// WHICH LINKS STAY IN THE APP (owner, 2026-11-06: "start making the desktop
// apps"). The app is gofarther.dev in its own window; anything else opens in
// the computer's browser, except the GitHub pages of "Connect GitHub" (they
// must come back to the app, which holds the sign-in).
"use strict";

// The test copy for trying the app (2026-11-11): GOFARTHER_HOME=https://test.gofarther.dev/ (only a gofarther.dev address).
const HOME = /^https:\/\/([a-z0-9-]+\.)?gofarther\.dev\/$/.test(process.env.GOFARTHER_HOME || "") ? process.env.GOFARTHER_HOME : "https://gofarther.dev/";
const APP_HOSTS = new Set(["gofarther.dev", "www.gofarther.dev", new URL(HOME).hostname]);
// GitHub's sign-in, two-step check, and app-install pages (Connect GitHub).
const GITHUB_INSIDE = [/^\/login(\/|$|\?)/, /^\/session(s)?(\/|$|\?)/, /^\/apps\/[\w.-]+\/installations(\/|$|\?)/, /^\/settings\/installations(\/|$|\?)/, /^\/sessions\/two-factor/];

// THE SIGN-IN RETURNS (owner, 2026-12-10: Connect GitHub stuck on GitHub's "You are being redirected" page): GitHub sends the
// user back to the Worker's public address, coder.gofarther.dev/api/coder/... (CODER_PUBLIC_URL), not gofarther.dev. That host
// was not the app's, so the return was stopped and handed to the computer's browser, which is not signed in. Only those
// return addresses stay inside; coder.gofarther.dev is never one of the app's own pages (isAppPage).
const RETURN_HOSTS = new Set(["coder.gofarther.dev"]);
const RETURN_PATHS = /^\/api\/coder\/(github|connectors)\/callback\/?$/;

/** Does this address open inside the app's window? */
function isInsideApp(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  if (APP_HOSTS.has(u.hostname)) return true;
  if (RETURN_HOSTS.has(u.hostname)) return RETURN_PATHS.test(u.pathname);
  if (u.hostname === "github.com") return GITHUB_INSIDE.some((re) => re.test(u.pathname));
  return false;
}

/** May this address be handed to the computer's browser? (web pages and email only) */
function isSafeOutside(raw) {
  try { const u = new URL(String(raw)); return u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:"; } catch { return false; }
}

/** Is this one of the app's own pages (gofarther.dev, never GitHub's), which may ask the app for things? */
function isAppPage(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { return false; }
  return u.protocol === "https:" && !u.username && !u.password && !u.port && APP_HOSTS.has(u.hostname);
}

/** A page's own link (gofarther.dev/page/<id>, 2026-11-30): opened in a new tab on the web, so in the app it goes to
 *  the computer's browser instead of replacing the chat in the app's window. */
function isPageLink(raw) {
  try { const u = new URL(String(raw)); return isAppPage(raw) && /^\/page\/[A-Za-z0-9]{22}\/?$/.test(u.pathname); } catch { return false; }
}

// THE BRIDGE ANSWERS ONLY THE WINDOW'S OWN TOP FRAME ON GOFARTHER.DEV (2026-11-30): an IPC call from a frame inside the page,
// another window, or any other site is refused (main.js's allowed()).
function fromAppFrame(e, win) {
  try { return !!e && !!e.senderFrame && !!e.sender && e.senderFrame === e.sender.mainFrame && !!win && e.sender === win.webContents && isAppPage(e.senderFrame.url) && !/^\/page\//.test(new URL(e.senderFrame.url).pathname); } catch { return false; }
}

/** THE MICROPHONE, FOR VOICE DICTATION ONLY (2026-12-01): a "media" request is allowed only for the microphone (never the
 *  camera or the screen), only from gofarther.dev's own top page (never a page's own link /page/..., a frame inside it, or GitHub).
 *  Everything else the site may ask: notifications and copying, as before. */
function mayAllow(permission, details, wc, frameUrl) {
  if (["notifications", "clipboard-sanitized-write"].includes(permission)) return true;
  if (permission !== "media") return false;
  const d = details || {};
  const types = Array.isArray(d.mediaTypes) ? d.mediaTypes : [];
  if (!types.length || types.some((t) => t !== "audio")) return false;
  if (d.isMainFrame === false) return false;
  const url = String(frameUrl || d.requestingUrl || "");
  try { if (/^\/page\//.test(new URL(url).pathname)) return false; } catch { return false; }
  return isAppPage(url) && (!wc || typeof wc.getURL !== "function" || isAppPage(wc.getURL()));
}

/** The permission CHECK for the microphone (2026-12-12): Electron's check often says mediaType "unknown" or nothing at all for a
 *  microphone, which used to be read as "other" and refused. Audio, unknown or missing count as audio; video still never passes;
 *  every other limit of mayAllow (app page only, main frame, never /page/) stays. */
function mayCheckMedia(details, wc, origin) {
  const d = details || {};
  const t = d.mediaType;
  const type = !t || t === "audio" || t === "unknown" ? "audio" : "other";
  return mayAllow("media", { mediaTypes: [type], isMainFrame: d.isMainFrame === false ? false : true }, wc, d.requestingUrl || String(origin || "") + "/");
}

// SIGN IN WITH APPLE, GOOGLE OR GITHUB (2026-12-11): the start opens in the computer's browser (where the user is signed in
// to the provider); the finished sign-in comes back as gofarther://signin?id=<43 characters>.
function isSigninStart(raw) {
  try { const u = new URL(String(raw)); return isAppPage(raw) && u.pathname === "/api/auth/oauth/start"; } catch { return false; }
}
/** The one-time id in a gofarther://signin link, or "" for anything else. */
function signinIdOf(raw) {
  const m = /^gofarther:\/\/signin\/?\?id=([A-Za-z0-9_-]{43})$/.exec(String(raw || ""));
  return m ? m[1] : "";
}

module.exports = { HOME, isSigninStart, signinIdOf, isInsideApp, isSafeOutside, isAppPage, isPageLink, fromAppFrame, mayAllow, mayCheckMedia };
