// FILES CODER SENT YOU IN A LOCAL CHAT (2026-12-17; send_user_file, the owner: "can we turn it on and customize it for
// local?"). The file is already on this computer, so nothing is uploaded: the chat's runner tells this process the paths
// send_user_file sent (local.js, a "sent" message), kept per chat in the app's data folder so a chat reopened later still
// shows them. The page (served from gofarther.dev, which cannot load file:// addresses) may then, for those paths only:
//   read   a picture (png, jpg, jpeg, gif, webp) as a data: address, at most READ_MAX bytes;
//   open   the file in the computer's default app (shell.openPath);
//   show   it in its folder (Finder, Explorer: shell.showItemInFolder);
//   check  which of them are still there ("File no longer there").
// Never a path the page names that this chat's runner did not send, and never through a link that was put there since.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { writeWhole } = require("./keep-file.js");

const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;
/** The most a picture read for the page can be. */
const READ_MAX = 20 * 1024 * 1024;
/** How many paths a chat keeps (the oldest go first), and how many chats. */
const PER_CHAT = 500;
const CHATS_MAX = 2000;
const PICTURES = Object.freeze({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", mp4: "video/mp4" }); // (mp4: a video Mate made, 2026-12-25.)
const pictureType = (p) => PICTURES[String(path.extname(String(p || "")).slice(1)).toLowerCase()] || "";

/**
 * `file`: where the lists are kept. `fsx`: node:fs (tests pass their own). `openPath(p)` → "" or an error's words;
 * `showItem(p)`: Electron's shell.
 */
function makeSentFiles({ file, fsx = fs, openPath = async () => "", showItem = () => {} } = {}) {
  let data = null;
  const load = () => {
    if (data) return data;
    try { const v = JSON.parse(fsx.readFileSync(file, "utf8")); data = v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { data = {}; }
    return data;
  };
  const save = () => { if (!file) return; try { writeWhole(file, JSON.stringify(data), { fsx }); } catch { /* this run only */ } };
  const norm = (p) => (typeof p === "string" && p && p.length <= 4096 && !p.includes("\0") && path.isAbsolute(p) ? path.resolve(p) : "");

  /** The runner's word: these paths were sent in `chat`. */
  function add(chat, paths) {
    chat = String(chat || "");
    if (!CHAT_ID.test(chat)) return false;
    const list = (Array.isArray(paths) ? paths : []).map(norm).filter(Boolean);
    if (!list.length) return false;
    const d = load();
    const had = Array.isArray(d[chat]) ? d[chat] : [];
    delete d[chat]; // (Put last again: past CHATS_MAX the chat that sent a file longest ago goes, never this one.)
    d[chat] = [...had.filter((x) => !list.includes(x)), ...list].slice(-PER_CHAT);
    const chats = Object.keys(d);
    if (chats.length > CHATS_MAX) for (const c of chats.slice(0, chats.length - CHATS_MAX)) delete d[c];
    save();
    return true;
  }
  /** Whether `p` is a path this chat's runner sent: its full path, as sent. → the path, or "". */
  function allowed(o) {
    const chat = String((o && o.chat) || ""), p = norm(o && o.path);
    if (!CHAT_ID.test(chat) || !p) return "";
    const list = load()[chat];
    return Array.isArray(list) && list.includes(p) ? p : "";
  }
  /** The file as it is now: a regular file, not a link (one put there since it was sent is refused). */
  const now = (p) => { let st; try { st = fsx.lstatSync(p); } catch { return null; } return st.isFile() && !st.isSymbolicLink() ? st : null; };

  /** A picture this chat sent, as a data: address. → { ok, url, type, size } | { ok: false, gone?, error }. */
  function read(o) {
    const p = allowed(o);
    if (!p) return { ok: false, error: "not a file this chat sent" };
    const type = pictureType(p);
    if (!type) return { ok: false, error: "only a picture is shown in the chat" };
    const st = now(p);
    if (!st) return { ok: false, gone: true, error: "File no longer there" };
    if (st.size > READ_MAX) return { ok: false, big: true, size: st.size, error: "too big to show in the chat (over " + READ_MAX / 1048576 + " MB)" };
    let buf;
    try { buf = fsx.readFileSync(p); } catch { return { ok: false, gone: true, error: "File no longer there" }; }
    if (buf.length > READ_MAX) return { ok: false, big: true, size: buf.length, error: "too big to show in the chat (over " + READ_MAX / 1048576 + " MB)" };
    return { ok: true, type, size: buf.length, url: "data:" + type + ";base64," + buf.toString("base64") };
  }
  /** Which of `paths` this chat sent are still there: { path: true | false }; a path it did not send is left out. */
  function check(o) {
    const out = {};
    for (const x of (Array.isArray(o && o.paths) ? o.paths : []).slice(0, 100)) {
      const p = allowed({ chat: o.chat, path: x });
      if (p) out[x] = !!now(p);
    }
    return { ok: true, paths: out };
  }
  /** Open it in the computer's default app. */
  async function open(o) {
    const p = allowed(o);
    if (!p) return { ok: false, error: "not a file this chat sent" };
    if (!now(p)) return { ok: false, gone: true, error: "File no longer there" };
    const err = await openPath(p);
    return err ? { ok: false, error: String(err).slice(0, 200) } : { ok: true };
  }
  /** Show it in its folder. */
  function show(o) {
    const p = allowed(o);
    if (!p) return { ok: false, error: "not a file this chat sent" };
    if (!now(p)) return { ok: false, gone: true, error: "File no longer there" };
    showItem(p);
    return { ok: true };
  }
  return { add, allowed, read, check, open, show };
}

module.exports = { makeSentFiles, READ_MAX, PICTURES, pictureType };
