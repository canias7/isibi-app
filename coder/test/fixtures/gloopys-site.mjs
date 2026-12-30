// SEVERAL GLOOPYS, made up, for the page's tests and pictures: what the server answers for one-site.mjs's `gloopy`, kept in memory
// and changed by the page's own requests. No network, no model, no computer.
import { hello } from "../../src/gloopy-hello.mjs";
import { FIRST_ROWS, TOOL_PERMISSIONS, ALL_KEYS, permissionOn, permissionLabel, cleanPermissions, onPage, earlierRows, LOCKED_ROWS } from "../../container/gloopy-permissions.mjs";
import * as M from "../../container/mate-core.mjs";
import { checkWatch } from "../../container/gloopy-watch.mjs";
import { shownWatch } from "../../src/gloopy-watches.mjs";
import { okHost } from "../../container/coder-secrets.mjs";
export const MAIN = "gloopy-main";
export function gloopys({ now = Date.now(), pic = "", empty = false, schedules = [], watches = [], apps = {}, connectors = [], log = [], files = [], local = false, plugins = null } = {}) {
  const at = (h, m, d = 0) => { const t = new Date(now); t.setDate(t.getDate() - d); t.setHours(h, m, 0, 0); return t.getTime() > now ? now - 6e4 - (1440 - h * 60 - m) : t.getTime(); }; // (before that hour of the day: a minute ago, in the same order)
  const one = (id, name, shape, last, when, extra) => ({ id, kind: "gloopy", name, title: name, look: { shape }, job: "", last, at: when, where: "cloud", status: "idle", waiting: null, pending: null, turn: 1, ...extra });
  const g = { chats: [one(MAIN, "Mate", "drip", "", at(7, 0)), ...(empty ? [] : [
    one("gloopy-chat-inbox0000001", "Inbox", "cat", "3 emails need you today", at(9, 2), { job: "Read my email every morning, tell me what matters, and draft the replies." }),
    one("gloopy-chat-travel000001", "Travel", "bunny", "Found a nonstop for $218", at(8, 41), { pending: { id: "a1", step: "Book this flight" }, job: "Find me good flights" }),
    one("gloopy-chat-money0000001", "Money", "robot", "Your rent went out on time", at(18, 0, 1), local ? { where: "local" } : {}),
    one("gloopy-chat-shop00000001", "Shopping", "mushroom", "That jacket is 30% off now", at(12, 0, 2)), one("gloopy-chat-research0001", "Research", "octopus", "Your report is ready", at(12, 0, 3))])],
    events: { [MAIN]: [], "gloopy-chat-travel000001": [
      { type: "user", at: at(8, 38), text: "Find flights to Austin Thursday, back Sunday. No red-eyes." }, { type: "text", text: "On it. Checking your calendar and a few sites." }, { type: "text", text: "You're free both days 👍" },
      { type: "text", text: "Best one is **nonstop for $218**. Leaves Thursday 8:10 AM, back Sunday 5:30 PM." }, { type: "approval", id: "a1", at: now, step: "Book this flight", detail: "$218 · card ending 4242" }],
      "gloopy-chat-money0000001": [{ type: "user", at: at(18, 0, 1), text: "Add up the receipts in my Taxes folder" }, { type: "done", text: "Done. 42 receipts, **$3,180** in total. I saved the list as receipts.xlsx in the same folder." }] },
    files: [...files], own: {}, notes: "Lives in Austin.", schedules: [...schedules], watches: structuredClone(watches), log: [...log], paused: false, posts: [], n: 0, groups: [], routines: [] };
  g.view = (x) => { const m = g.chats.map((c) => ({ id: c.id, name: c.name, job: c.job, look: c.look })); return { ...M.groupEntry(x, m), events: x.events, queue: x.queue.map((q) => q.to), now: x.now ? { to: x.now.to, by: "", at: x.now.at, on: true } : null, waits: x.waits, held: x.held || "" }; };
  const find = (id) => g.chats.find((c) => c.id === id), json = (body, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  /** The one whose turn it is in a group says this (and hands on). */
  g.says = (i, text, o = {}) => { const x = g.groups[i], who = x.now.to, n = ++g.n, d = M.memberDone(M.begun(x, x.now.mid, n, 0), { who, name: find(who).name, turn: n, state: "done", text, hands: [], ...o }); g.groups[i] = M.takeNext(d, "t" + n) || d; };
  /** Answers the page's requests about Gloopy (put on a page of one-site.mjs). */
  g.route = (p) => p.route(/\/api\/coder\/(?:projects\/gloopy-|(?:gloopy(?:\/(?:notes|routines))?|gloopy\/(?:groups|share)[^?]*|owner-skills|plugins)(?:[/?]|$))/, async (r) => {
    const q = r.request(), u = new URL(q.url()), path = u.pathname.slice("/api/coder".length), m = q.method(); let b = {}; try { b = q.postDataJSON() || {}; } catch { /* none */ }
    if (m !== "GET") g.posts.push([m, path, b]);
    const say = (x, s) => r.fulfill(json(x, s)).catch(() => {});
    if (g.answer) { const a = g.answer(m, path, b); if (a) return say(a.body, a.status); }
    if (path === "/gloopy") return say(u.searchParams.get("brief") === "1" ? { ok: true, gloopy: find(MAIN) } : { ok: true, gloopy: find(MAIN), chats: g.chats, events: g.events[MAIN], browser: true, screen: true });
    // Group chats, by the real rules; what a member says is put there by the test (g.says).
    if (path.startsWith("/gloopy/groups")) {
      const [, , , gid, act] = path.split("/"), i = g.groups.findIndex((x) => x.id === gid), x = g.groups[i], mates = g.chats, done = (n) => { if (n) g.groups[i] = n; return say({ ok: true, group: g.view(g.groups[i]) }); };
      if (!gid) { if (m === "GET") return say({ ok: true, groups: g.groups.map((y) => { const { events: _e, ...r } = g.view(y); return r; }) }); const f = M.groupFields(b, mates); if (f.error) return say({ error: f.error }, 400); const n = M.newGroup("group-" + String(++g.n).padStart(12, "0"), f.set); g.groups.push(n); return say({ ok: true, group: g.view(n) }); }
      if (!x) return say({ error: "That group was deleted." }, 404);
      if (m === "DELETE") { g.groups.splice(i, 1); return say({ ok: true }); }
      if (m === "GET") return done();
      if (act === "message") { const r = M.personSays(x, { text: b.text, mid: b.mid, reply: M.cleanReply(b.reply), files: [] }, mates.filter((y) => x.members.includes(y.id))); return done(M.takeNext(r.group, "t" + ++g.n) || r.group); }
      if (act === "stop") return done(M.stopGroup(x)); if (act === "react") return done(M.reactIn(x, { at: b.at, emoji: b.emoji }));
      return done(M.changeGroup(x, M.groupFields(b, mates, x).set, (y) => find(y).name));
    }
    // A Mate's link (g.link: what it holds; g.skills: the person's own).
    if (path.startsWith("/gloopy/share")) {
      const [, , , lid, add] = path.split("/"), c = find(b.chat || u.searchParams.get("chat")), jobs = g.schedules.filter((x) => c && (x.chat || MAIN) === c.id);
      if (lid) { if (!g.link) return say({ error: "This link doesn’t work any more: whoever made it deleted it." }, 404); if (!add) return say({ ok: true, mate: g.link.mate, mine: false }); const nid = "gloopy-chat-made0000000" + ++g.n; g.chats.push(one(nid, g.link.mate.name, g.link.mate.look.shape, "", Date.now(), { job: g.link.mate.job, turn: 0 })); g.events[nid] = []; return say({ ok: true, project: find(nid), kept: g.kept || [], late: 0 }); }
      if (m === "DELETE") { g.link = null; return say({ ok: true, link: null }); }
      if (m === "POST") g.link = { id: "mate-" + "a".repeat(22), url: "https://gofarther.dev/?mate=mate-" + "a".repeat(22), at: 1, updated: 2, mate: { name: c.name, look: c.look, job: c.job, skills: (g.skills || []).filter((x) => b.skills.includes(x.name)), schedules: jobs.filter((x) => b.schedules.includes(x.id)) } };
      return say({ ok: true, link: g.link || null, skills: g.skills || [], schedules: jobs });
    }
    if (path === "/gloopy/routines") return say({ ok: true, event: { at: Date.now(), type: "routine_done", id: b.id, did: b.do } });
    if (path === "/gloopy/chats" && m === "GET") return say({ ok: true, chats: g.chats });
    if (path === "/gloopy/chats") { const id = "gloopy-chat-made0000000" + ++g.n, h = hello({ name: b.name, job: b.job, person: b.person }); g.chats.push(one(id, b.name, b.look.shape, h.last, Date.now(), { job: b.job, turn: 0 })); g.events[id] = h.events; return say({ ok: true, project: find(id) }); }
    if (path === "/gloopy/notes") { g.notes = b.notes; return say({ ok: true }); }
    if (path.startsWith("/gloopy/chats/") && path.endsWith("/memory")) { g.own[path.split("/")[3]] = b.memory; return say({ ok: true }); }
    if (path.startsWith("/gloopy/chats/") && m === "GET") return say({ ok: true, gloopy: find(path.split("/")[3]), memory: g.own[path.split("/")[3]] || "", notes: g.notes });
    if (path.startsWith("/gloopy/chats/")) { const c = find(path.split("/")[3]); Object.assign(c, { ...b, title: b.name, look: { ...c.look, ...b.look } }); return say({ ok: true, project: c }); }
    if (plugins && path === "/plugins/from-github") return say({ ok: true, installed: [{ id: "lint-guard@acme", name: "lint-guard", title: "lint-guard", by: "Acme", description: "Checks code before a commit", enabled: true }], list: [] });
    if (plugins && m === "GET" && (path === "/plugins" || path === "/owner-skills")) return say({ ok: true, ...(path === "/plugins" ? plugins : plugins.skills) });
    const [, , id, action] = path.split("/"), c = find(id);
    if (action === "schedules") {
      if (b.add) g.schedules.push({ id: "s" + ++g.n, name: String(b.add.task).slice(0, 60), when: "every day at " + b.add.time, next: Date.now() + 36e5, ...b.add });
      if (b.edit) Object.assign(g.schedules.find((x) => x.id === b.edit.id), { ...b.edit, name: b.edit.task });
      if (b.remove) g.schedules = g.schedules.filter((x) => x.id !== b.remove);
      for (const [k, v] of [["pause", true], ["resume", false]]) if (b[k]) g.schedules.find((x) => x.id === b[k]).paused = v;
      if (typeof b.paused === "boolean") g.paused = b.paused;
      return say({ ok: true, schedules: g.schedules, paused: g.paused, log: g.log });
    }
    if (action === "watches") {
      const x = g.watches.find((w) => w.id === b.id), ready = (n) => ({ ok: true, name: n });
      try {
        if (b.action === "add" && b.instructions) g.watches.push({ ...b, action: undefined, id: "w00000000" + String(++g.n).padStart(2, "0"), at: now, title: b.name || b.instructions, words: b.instructions, checked: Date.now(), until: now + b.days * 864e5 });
        else if (b.action === "add") g.watches.push({ ...checkWatch(b, { now, okHost }), id: "w00000000" + String(++g.n).padStart(2, "0"), at: now, chat: b.chat, checked: Date.now() });
        if (b.action === "edit") Object.assign(x, checkWatch(b, { now, okHost, was: x }), { chat: b.chat || x.chat });
        if (b.action === "remove") g.watches = g.watches.filter((w) => w !== x);
        if (b.action === "pause") x.paused = true;
        if (b.action === "resume") { delete x.paused; delete x.ended; }
      } catch (e) { return say({ error: e.message }, 400); }
      return say({ ok: true, ...(b.action ? {} : { watches: g.watches.map((w) => ({ ...(w.instructions ? w : shownWatch(w)), chat: w.chat, at: w.at, alerts: w.alerts || [] })), connectors, apps: { mail: ready("Gmail"), calendar: ready("Google Calendar"), github: ready("ana"), linear: { ok: false, why: "Connect Linear in Plugins first." }, sentry: ready("Sentry"), pagerduty: ready("PagerDuty"), ...apps } }) });
    }
    if (action === "permissions") {
      if (b.set) g.perms = { ...g.perms, ...b.set };
      return say({ ok: true, permissions: cleanPermissions(g.perms), list: FIRST_ROWS.filter((t) => onPage(t.key)), tools: TOOL_PERMISSIONS.filter((t) => !t.first && onPage(t.key)), locked: LOCKED_ROWS, earlier: earlierRows(g.perms).map((x) => ({ ...x, label: permissionLabel(x.key) })), plugins: g.plugins || [], on: Object.fromEntries(ALL_KEYS.map((k) => [k, permissionOn(k)]).filter((x) => x[1])), modes: ["ask", "allow", "deny"] });
    }
    if (action === "files") { if (b.remove) g.files = g.files.filter((x) => x.id !== b.remove); return path.split("/")[4] ? r.fulfill({ status: 200, contentType: "text/plain", body: "hello" }).catch(() => {}) : say({ ok: true, files: g.files }); }
    if (action === "screen") return say({ ok: true, view: "screen", hash: "a1", ...(u.searchParams.get("since") ? { same: true } : { shot: pic }), w: 1280, h: 800, control: false, working: false });
    if (!c) return say(path.startsWith("/projects/") ? { error: "not found" } : { ok: true, installed: [], saved: [], plugin: [], catalog: [] }, path.startsWith("/projects/") ? 404 : 200);
    if (!action && m === "DELETE") { if (id === MAIN) g.events[MAIN] = []; else g.chats = g.chats.filter((x) => x !== c); return say({ ok: true }); }
    if (!action && m === "GET") return say({ project: c, events: g.events[id] || [], messages: [], queue: [], running: false });
    if (action === "react") { g.events[id] = g.events[id].map((e) => (e.at === b.at ? { ...e, react: b.emoji } : e)); return say({ ok: true, at: b.at, emoji: b.emoji }); }
    if (action === "messages" || action === "turn") return say({ ok: true, project: { ...c, status: "running" }, next: 0 });
    return say({ ok: true, events: [], next: 0, running: c.status === "running", project: c });
  });
  return g;
}
/** The account's plugins and skills as the server lists them. */
export const PLUGINS = (() => {
  const one = (name, description, o) => ({ name, description, category: "", contents: "", skills: [], commands: [], agents: [], hooks: [], connectors: [], installed: true, id: name, enabled: true, tokens: 0, ...o });
  const installed = [one("office", "Minutes, letters and reports", { skills: ["minutes"], connectors: ["Notion"] }), one("lint-guard", "Checks code before a commit", { commands: ["lint"], hooks: ["PreToolUse (Bash)"] })];
  return { installed, catalog: [one("testing", "Write tests in the repository's style", { installed: false, hooks: ["PostToolUse"] }), one("travel", "Trips from start to end", { installed: false, skills: ["plan-a-trip"] })], markets: [], suggested: [], skills: { saved: [{ name: "weekly-report", description: "How I like my weekly report" }], plugin: [{ name: "office:minutes", description: "Write down who does what", source: "plugin office" }, { name: "lint-guard:lint", description: "Lint it", source: "plugin lint-guard", command: true }], catalog: [] } };
})();
