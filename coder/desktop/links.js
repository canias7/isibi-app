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

/** Does this address open inside the app's window? */
function isInsideApp(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  if (APP_HOSTS.has(u.hostname)) return true;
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

module.exports = { HOME, isInsideApp, isSafeOutside, isAppPage, isPageLink, fromAppFrame };
