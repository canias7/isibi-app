// WHERE MATE'S BROWSER ON THIS COMPUTER IS SIGNED IN (2026-12-25): the sites it was signed in to, by the person or with a saved login,
// for Settings, Browser, and signing it out of one. The list is a small file on this computer (userData/gloopy-signins.json), a list for
// each account's browser profile; only the site, when and how, never a username. The page never adds to it: the browser pane does.
// No Electron in this file, so the tests run it.
"use strict";
const { writeWhole, readKept } = require("./keep-file.js");

const MOST = 50, HOW = ["form", "saved", "code"];
const SITE = /^[a-z0-9.-]+\.[a-z0-9-]+(:\d{1,5})?$/, LOCAL = /^(localhost|\[?::1\]?)(:\d{1,5})?$/;
/** A site as the list keeps it, or "". */
const siteOf = (x) => { const s = String(x || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""); return SITE.test(s) || LOCAL.test(s) ? s : ""; };
const host = (s) => s.replace(/:\d+$/, "").replace(/^www\./, "");
const under = (a, b) => a === b || a.endsWith("." + b);
/** A cookie of this site: its own, a page under it, or one a parent domain shares with it (never a public suffix's: no browser keeps one). */
const cookieIs = (domain, site) => { const d = host(String(domain || "").toLowerCase().replace(/^\./, "")), s = host(site); return !!d && (under(d, s) || under(s, d)); };

/** `session(part)`: that profile's Electron session. */
function makeSignins({ file, session, now = Date.now }) {
  const all = () => readKept(file, (x) => x && typeof x === "object" && !Array.isArray(x)) || {};
  const list = (part) => { const l = all()[part]; return (Array.isArray(l) ? l : []).filter((x) => x && siteOf(x.site) === x.site).map((x) => ({ site: x.site, at: Number(x.at) || 0, how: HOW.includes(x.how) ? x.how : "form" })).slice(0, MOST); };
  const keep = (part, l) => writeWhole(file, JSON.stringify({ ...all(), [part]: l.slice(0, MOST) }));
  return {
    list,
    note(part, site, how) { const s = siteOf(site); if (!s) return false; keep(part, [{ site: s, at: now(), how: HOW.includes(how) ? how : "form" }, ...list(part).filter((x) => x.site !== s)]); return true; },
    /** Signed out: the site's cookies one by one, and what its own pages keep. → { ok, cookies } or { error }. */
    async signOut(part, site) {
      const s = siteOf(site); if (!s) return { ok: false, error: "Give a site, like shop.example." };
      const ses = session(part), gone = (await ses.cookies.get({})).filter((c) => cookieIs(c.domain, s));
      for (const c of gone) await ses.cookies.remove((c.secure ? "https://" : "http://") + String(c.domain || "").replace(/^\./, "") + (c.path || "/"), c.name);
      const hosts = [...new Set([s, host(s), "www." + host(s), ...gone.map((c) => String(c.domain || "").replace(/^\./, ""))])].filter((h) => siteOf(h) && under(host(h), host(s)));
      for (const h of hosts) for (const p of ["https://", "http://"]) await ses.clearStorageData({ origin: p + h, storages: ["localstorage", "indexdb", "cachestorage", "serviceworkers", "filesystem"] }).catch(() => {});
      if (ses.cookies.flushStore) await ses.cookies.flushStore().catch(() => {});
      keep(part, list(part).filter((x) => host(x.site) !== host(s)));
      return { ok: true, cookies: gone.length };
    },
    /** The browsing data was cleared, or the account's things removed: nothing is signed in. */
    clear(part) { keep(part, []); },
  };
}

module.exports = { makeSignins, siteOf, cookieIs };
