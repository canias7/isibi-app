// SAVED LOCAL ENVIRONMENTS (2026-12-02; the desktop docs' "Environment configuration"): "A saved environment is an entry in
// the environment selector that records where Claude runs, so you can start later sessions there. A local or SSH environment
// also holds the folders Claude works in." Each one here: a name, its folders (trusted folders from the folder list), its
// environment variables ("one KEY=value per line"; "Only sessions you start from that environment get the variables") and
// its Worktree default. Kept on this computer only (userData/local-envs.json), never on Coder's server.
//
// "Environments that Desktop creates for you": the first time the list is read, up to eight are made from the local folders
// used most in the last month. Only Local: the Cloud tab is paused and there is no SSH or WSL here.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const MAX_ENVS = 50;
const AUTO_MAX = 8;
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const USES_MAX = 500;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
// (Names the app or the runner sets itself: "your sessions get its value for those instead of yours". PATH has its own
// instructions in the docs, so it is not taken from here either.)
const OWN = /^(PATH|HOME|CODER_.*|ELECTRON_.*|XAI_API_KEY)$/;
const ENV_ID = /^env-[a-f0-9]{12}$/;
const CHAT_ID = /^[a-z0-9][a-z0-9-]{2,40}$/;

/** "one KEY=value per line": { vars, skipped } (blank lines and # comments are skipped quietly). */
function parseVars(text) {
  const vars = {}, skipped = [];
  for (const raw of String(text || "").split(/\r?\n/).slice(0, 500)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    const k = i > 0 ? line.slice(0, i).trim() : "";
    if (!ENV_NAME.test(k) || k.length > 200) { skipped.push(line.slice(0, 60)); continue; }
    if (OWN.test(k)) { skipped.push(k); continue; }
    vars[k] = line.slice(i + 1).slice(0, 32_000);
  }
  return { vars, skipped };
}

function makeEnvs({ file, folders, now = () => Date.now(), paths = path }) {
  const blank = () => ({ seeded: false, envs: [], uses: [], chats: {} });
  const read = () => {
    try {
      const v = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!v || typeof v !== "object") return blank();
      return { seeded: v.seeded === true, envs: Array.isArray(v.envs) ? v.envs.filter((e) => e && ENV_ID.test(e.id)) : [], uses: Array.isArray(v.uses) ? v.uses.filter((u) => u && typeof u.path === "string") : [], chats: v.chats && typeof v.chats === "object" ? v.chats : {} };
    } catch { return blank(); }
  };
  const write = (s) => { try { fs.mkdirSync(paths.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(s)); } catch { /* not kept */ } };
  const newId = () => "env-" + crypto.randomBytes(6).toString("hex");
  const view = (e) => ({ id: e.id, name: e.name, folders: e.folders.map((p) => ({ path: p, label: folders.show(p), name: paths.basename(p) || p, trusted: folders.isTrusted(p) })), vars: e.vars || "", worktree: !!e.worktree, auto: !!e.auto });

  // "The first time you open the Code tab … Desktop creates up to eight environments. The environments come from the local …
  // folders you used most in the last month." Counted from the chats started here, and the folder list's own dates.
  function seed(s) {
    const since = now() - MONTH_MS, count = new Map();
    for (const u of s.uses) if (u.at >= since) count.set(u.path, (count.get(u.path) || 0) + 1);
    for (const f of folders.recent()) if (f.trusted && !count.has(f.path) && typeof f.at === "number" && f.at >= since) count.set(f.path, 0);
    const top = [...count.entries()].filter(([p]) => folders.isTrusted(p)).sort((a, b) => b[1] - a[1]).slice(0, AUTO_MAX);
    for (const [p] of top) s.envs.push({ id: newId(), name: (paths.basename(p) || p).slice(0, 80), folders: [p], vars: "", worktree: false, auto: true });
    s.seeded = true;
  }

  function clean(o) {
    const name = String((o && o.name) || "").trim().slice(0, 80);
    if (!name) throw new Error("Give the environment a name.");
    const list = Array.isArray(o.folders) ? o.folders.map(String) : [];
    const fs2 = [...new Set(list)].slice(0, 20);
    if (!fs2.length) throw new Error("Add a folder for Coder to work in.");
    for (const p of fs2) if (!folders.isTrusted(p)) throw new Error("Only a trusted folder can be used.");
    const vars = String((o && o.vars) || "").slice(0, 64_000);
    return { name, folders: fs2, vars, worktree: o.worktree === true };
  }

  return {
    list() { const s = read(); if (!s.seeded) { seed(s); write(s); } return s.envs.map(view); },
    get(id) { const e = read().envs.find((x) => x.id === id); return e ? view(e) : null; },
    save(o) {
      const s = read(), c = clean(o || {});
      if (o && o.id) {
        const e = s.envs.find((x) => x.id === o.id);
        if (!e) throw new Error("That environment is gone.");
        Object.assign(e, c, { auto: false });
        write(s); return view(e);
      }
      if (s.envs.length >= MAX_ENVS) throw new Error("You have too many environments. Delete one first.");
      const e = { id: newId(), ...c, auto: false };
      s.envs.push(e); s.seeded = true; write(s); return view(e);
    },
    remove(id) { const s = read(); const n = s.envs.length; s.envs = s.envs.filter((x) => x.id !== id); write(s); return s.envs.length < n; },
    // A chat started in a folder: counted for the environments made for you.
    used(p) { if (typeof p !== "string" || !p) return; const s = read(); s.uses = [{ path: p, at: now() }, ...s.uses].slice(0, USES_MAX); write(s); },
    // The chat's environment and Worktree choice, remembered so its runner starts the same way after the app restarts.
    remember(chat, o) { if (!CHAT_ID.test(String(chat || ""))) return; const s = read(); s.chats[chat] = { env: ENV_ID.test(String(o.env || "")) ? o.env : "", worktree: o.worktree === true }; const keys = Object.keys(s.chats); if (keys.length > 1000) delete s.chats[keys[0]]; write(s); },
    chat(chat) { const c = read().chats[String(chat || "")]; return c && typeof c === "object" ? { env: String(c.env || ""), worktree: c.worktree === true } : null; },
    raw(id) { const e = read().envs.find((x) => x.id === id); return e ? { ...e, folders: [...e.folders] } : null; },
  };
}

module.exports = { makeEnvs, parseVars, AUTO_MAX, MONTH_MS, ENV_ID };
