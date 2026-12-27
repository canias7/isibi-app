// WHAT MATE WATCHES, LOOKED AT BY CODER'S WORKER (2026-12-25; container/gloopy-watch.mjs has the kinds, limits, words and compares).
// Each minute, from the host's tick, the ones due are looked at: a web page read from its address, an app's list through the person's
// own connected app. No AI call: only when what matters changed does Mate get a message with the task, as a call to one of its web
// addresses does, and what is new goes with it as data, never instructions. GitHub's news comes by itself (Coder's signed webhook).
// One in the person's own words (`when`, 2026-12-27) is read against them once when what it watches changed: src/mate-judge.mjs.
//
// Kept: coder/<uid>/gloopy/watches.json { items }, a page's last words in coder/<uid>/gloopy/watch-<id>.json, when a person's next
// look is in coder/gloopy-watch/<uid>.json, who watches a repository in coder/gloopy-watch-gh/<owner__repo>.json, and the marks that
// let nothing start twice in coder/gloopy-once/. A watch of a Mate on the person's own computer (chat "local-…") is looked at only while
// the app is open: the page asks (`look`), and what is new waits in the item (`ready`) until that computer takes it.
import { getJson, putJson, updateJson, readJson } from "./coder-store.mjs";
import { connectorsNow, callTool, permOf, unsetPerm, asksAlways, badgeOf } from "./coder-mcp.mjs";
import { lookOwn, canWatch } from "./mate-judge.mjs";
import { okHost } from "../container/coder-secrets.mjs";
import { permsHere } from "./team-shared.mjs";
import { placeShut } from "./team-place.mjs";
import { GLOOPY_ID, GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";
import { KINDS, WATCHES_PER_MATE, PAGES_MAX, WATCH_ID, byApp, checkWatch, watchWords, everyWords, pageAddress, pageLines, pageText, hasWords, lineWith, pageDiff, itemsOf, newItems, findTool, argsFor, jobOf, ALERTS_KEPT } from "../container/gloopy-watch.mjs";
import { readSchedules, changeSchedules, logRun, runsLeft, countRun, queueEvent, cardHolds, noteInChat } from "./gloopy-schedules.mjs";
import { callData, eventText, howOf } from "./gloopy-webhooks.mjs";
import { keysUnder, some } from "./host-cloud.mjs";
import { seesRepo } from "./coder-ghcloud.mjs";
import { isOwnText } from "./coder-github.mjs";

export const watchesKey = (uid) => ["coder", uid, "gloopy", "watches.json"].join("/");
const pageKey = (uid, id) => ["coder", uid, "gloopy", "watch-" + id + ".json"].join("/");
export const WATCH_DUE = "coder/gloopy-watch/", WATCH_GH = "coder/gloopy-watch-gh/", ONCE = "coder/gloopy-once/";
const dueKey = (uid) => WATCH_DUE + uid + ".json", ghKey = (repo) => WATCH_GH + String(repo).toLowerCase().replace("/", "__") + ".json";
const MIN = 60_000, DAY = 86_400_000;
/** A page read: at most this much, this long, and this many moves to another address. */
export const PAGE_BYTES = 2 * 1024 * 1024, PAGE_MS = 20_000, PAGE_HOPS = 5;
/** What waits for a computer that is off, at most; ended ones stay on the page this long; looks at once in one tick of a person. */
const READY_MAX = 5, ENDED_MS = 7 * DAY, LOOKS_AT_ONCE = 13, LEASE_MS = 2 * MIN;
const PERM = "t_watch";
export const isLocalChat = (c) => /^local-[a-z0-9-]{2,40}$/.test(String(c || ""));
const chatOf = (w) => (isLocalChat(w.chat) || GLOOPY_CHAT_ID.test(String(w.chat || "")) ? w.chat : GLOOPY_ID);

/** Once only: whether this is the first time. */
export async function firstTime(bucket, key, now = Date.now()) { return (await updateJson(bucket, ONCE + encodeURIComponent(key).slice(0, 300) + ".json", (x) => (x ? undefined : { at: now }))).wrote; }
/** What did not start after all may be sent again. */
export const againLater = (bucket, key) => bucket.delete(ONCE + encodeURIComponent(key).slice(0, 300) + ".json").catch(() => {});
export async function dropOldMarks(bucket, now = Date.now()) { for (const o of await keysUnder(bucket, ONCE)) { const at = o.uploaded ? new Date(o.uploaded).getTime() : Number(((await getJson(bucket, o.key, null).catch(() => null)) || {}).at) || 0; if (now - at > 3 * DAY) await bucket.delete(o.key).catch(() => {}); } }

const clean = (d, now) => (d && Array.isArray(d.items) ? d.items : []).filter((x) => x && WATCH_ID.test(String(x.id || "")) && KINDS[x.kind] && Array.isArray(x.on) && !(x.ended && now - Number(x.endedAt) > ENDED_MS));
export const readWatches = async (bucket, uid, now = Date.now()) => clean(await getJson(bucket, watchesKey(uid), null), now);
const live = (w) => !w.ended, going = (w) => !w.ended && !w.paused;
/** Changed in one conditional write, and the person's record of when the next look is. `f(items)` changes them; false: nothing is written. */
async function change(bucket, uid, email, f, now = Date.now()) {
  let out = null;
  await updateJson(bucket, watchesKey(uid), async (d) => { const items = clean(d, now); out = await f(items); return out === false ? undefined : { items }; }, { tries: 12 });
  // (From the watches as they are kept now, and once more when somebody changed them meanwhile: an older list never has the last word.)
  for (let i = 0, was = await readJson(bucket, watchesKey(uid), null); i < 5; i++) {
    const next = clean(was.value, now).filter((w) => going(w) && !isLocalChat(w.chat)).reduce((m, w) => Math.min(m, w.kind === "github" ? w.until : Math.min(w.next, w.until)), Infinity);
    if (Number.isFinite(next)) await putJson(bucket, dueKey(uid), { uid, email: String(email || ""), next }); else await bucket.delete(dueKey(uid)).catch(() => {});
    const is = await readJson(bucket, watchesKey(uid), null); if (is.etag === was.etag) break; was = is;
  }
  return out;
}

// ── LOOKING ──
/** A page's lines, or { trouble }. Only public https addresses, checked again at each move. */
export async function readPage(url, fetchFn) {
  let at = url;
  try {
    for (let i = 0; i <= PAGE_HOPS; i++) {
      const r = await fetchFn(at, { redirect: "manual", headers: { accept: "text/html,text/plain;q=0.9,*/*;q=0.5", "accept-language": "en", "user-agent": "Mozilla/5.0 (compatible; GoFartherMate/1.0; +https://gofarther.dev)" }, signal: AbortSignal.timeout(PAGE_MS) });
      if ([301, 302, 303, 307, 308].includes(r.status)) { at = pageAddress(new URL(String(r.headers.get("location") || ""), at).href, okHost); if (!at) return { trouble: "The page moved to an address that can't be watched." }; continue; }
      if (r.status === 401 || r.status === 403) return { trouble: "The page doesn't let Mate read it. It may need a sign-in." };
      if (r.status === 404 || r.status === 410) return { trouble: "There is no page at that address any more." };
      if (!r.ok) return { trouble: "The page didn't answer." };
      const type = String(r.headers.get("content-type") || "text/html");
      if (!/text\/|json|xml/i.test(type)) return { trouble: "That address is a file, not a page." };
      const parts = []; let n = 0;
      if (r.body) for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; n += value.length; parts.push(value); if (n > PAGE_BYTES) { await rd.cancel().catch(() => {}); break; } }
      const all = new Uint8Array(n); let k = 0; for (const p of parts) { all.set(p, k); k += p.length; }
      const lines = pageLines(pageText(all, type));
      return lines.join("").length < 20 ? { trouble: "The page shows nothing to read without a browser." } : { lines };
    }
    return { trouble: "The page keeps moving to another address." };
  } catch { return { trouble: "The page could not be reached." }; }
}
/** Which connected app and tool answer for this watch: { c, t, args } or { error } in plain words. */
function appFor(w, connectors) {
  const app = KINDS[w.kind].app || w.connector || "the app", f = findTool(w, connectors);
  if (!f) {
    const like = new RegExp(w.kind === "mail" ? "mail|outlook|zapier" : w.kind === "calendar" ? "calendar|zapier" : w.kind === "app" ? "$^" : w.kind, "i"), there = connectors.some((c) => !c.disabled && like.test(c.name + " " + c.url));
    // (There, but turned off, alone or with all the others: said as it is. 2026-12-26.)
    const off = !there && connectors.find((c) => c.disabled && (like.test(c.name + " " + c.url) || (w.connector ? c.id === w.connector || String(c.name).toLowerCase() === String(w.connector).toLowerCase() : w.tool && (c.tools || []).some((t) => t.name === w.tool))));
    if (off) return { error: off.name + " is turned off in Plugins." };
    return { error: there ? "The connected app has no list that can be looked at by itself. Ask Mate in its chat to set this up." : "Connect " + app + " in Plugins first." };
  }
  if (!f.t) return { error: "That app has no tool named " + String(w.tool || "") + "." };
  if (!f.t.readOnly || asksAlways(f.c, f.t)) return { error: "Only a tool that just reads can be used to watch." };
  if (!unsetPerm(f.c, f.t) && permOf(f.c, f.t) !== "allow") return { error: "“" + (f.t.title || f.t.name) + "” is not set to Always allow on the Permissions page, so it can't be looked at by itself." };
  return f;
}
/** A connected app's list, read: { text } or { trouble } in plain words. */
async function callApp(env, bucket, uid, c, t, args, { fetchFn, now }) {
  const r = await callTool(env, bucket, uid, c.id, t.name, args, { fetchFn, now, side: "mates" }).catch(() => null);
  if (!r) return { trouble: c.name + " could not be reached." };
  return r.isError ? { trouble: /sign.?in|unauthori|expired|reconnect/i.test(r.text) ? "Connect " + c.name + " again in Plugins." : c.name + " didn't answer the way it should." } : r;
}
/** One look: { news, keep, ...} or { trouble }. `first`: what is there now counts as seen. */
async function look(env, bucket, uid, w, { fetchFn, now, first = false, email = "", ctx }) {
  if (w.when) {
    const cs = w.kind === "app" ? await connectorsNow(bucket, uid, "mates") : [], mine = (c) => c.id === w.connector || String(c.name).toLowerCase() === String(w.connector).toLowerCase();
    const app = () => { const c = cs.find((x) => mine(x) && !x.disabled) || cs.find(mine); return !c ? { trouble: "Connect " + (w.app || w.connector) + " in Plugins first." } : c.disabled ? { trouble: c.name + " is turned off in Plugins." } : c; };
    return lookOwn(env, bucket, uid, w, { email, fetchFn, ctx, now, first, pageKey: pageKey(uid, w.id), read: (u) => readPage(u, fetchFn), app, call: (c, t, args) => callApp(env, bucket, uid, c, t, args, { fetchFn, now }) });
  }
  if (w.kind === "page") {
    const p = await readPage(w.url, fetchFn); if (p.trouble) return p;
    if (w.on[0] !== "changed") { const has = hasWords(p.lines, w.text), was = first ? null : w.has === true; return { set: { has }, has, news: !first && was !== has && has === (w.on[0] === "appears") ? { n: 1, data: "address: " + w.url + "\nthe page " + (has ? "now says" : "no longer says") + ": " + w.text + "\n\n" + near(p.lines, w.text) } : null }; }
    const d = first ? { added: [], gone: [] } : pageDiff(((await getJson(bucket, pageKey(uid, w.id), null)) || {}).lines || [], p.lines, w.text);
    const n = d.added.length + d.gone.length;
    return { page: p.lines, news: n ? { n, data: "address: " + w.url + (d.added.length ? "\n\nnew on the page:\n" + d.added.slice(0, 60).join("\n") : "") + (d.gone.length ? "\n\nno longer on the page:\n" + d.gone.slice(0, 60).join("\n") : "") } : null };
  }
  const f = appFor(w, await connectorsNow(bucket, uid, "mates")); if (f.error) return { trouble: f.error };
  const args = w.tool ? f.args : argsFor(w, f.c, f.t);
  const r = await callApp(env, bucket, uid, f.c, f.t, args, { fetchFn, now }); if (r.trouble) return r;
  const items = itemsOf(r.text), got = newItems(w, items, first ? null : w.seen || {});
  return { set: { seen: got.seen, app: f.c.name }, news: got.news.length ? { n: got.news.length, data: "from: " + f.c.name + "\n\n" + got.news.slice(0, 10).map((x) => x.text).join("\n\n") + (got.news.length > 10 ? "\n\nand " + (got.news.length - 10) + " more" : ""), ids: got.news.map((x) => x.id + " " + x.state) } : null };
}
const near = (lines, text) => { const i = Math.max(0, lineWith(lines, text)); return "the page's words around it:\n" + lines.slice(Math.max(0, i - 6), i + 7).join("\n"); };

// ── STARTING ITS JOB ──
/** What it brought, fenced as data (gloopy-webhooks.mjs callData). */
const fenced = (text) => callData(new Headers(), new TextEncoder().encode(text));
/** Mate gets the task and what is new; busy, or past the runs of this hour, it waits its turn (runDue says so in the chat when it can't run today). Answers "started", "queued", "paused" or "full". */
export async function startOnEvent(env, { uid, email, coder, w, data, now }) {
  const bucket = env.CODER_BUCKET, sd = await readSchedules(bucket, uid), it = { id: w.id, name: w.name, event: { hook: w.id } };
  const kept = (why) => changeSchedules(bucket, uid, email, (d) => logRun(d, it, "skipped", why, now));
  if (sd.paused) { await kept("Mate was paused"); return "paused"; }
  let chat = chatOf(w), meta = await getJson(bucket, "coder/" + uid + "/" + chat + "/meta.json", null);
  if (!meta && chat !== GLOOPY_ID) { chat = GLOOPY_ID; meta = await getJson(bucket, "coder/" + uid + "/" + chat + "/meta.json", null); }
  if (runsLeft(sd, now) && !(meta && meta.status === "running") && !cardHolds(meta, now)) {
    const r = await coder(new Request("https://gofarther.dev/api/coder/projects/" + chat + "/message", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: eventText(w.name, jobOf(w), data, now, false, howOf(w.id)), scheduled: { id: w.id, name: w.name, when: watchWords(w), event: true } }) }), { id: uid, email }).catch(() => null);
    if (r && r.status === 200) { await changeSchedules(bucket, uid, email, (d) => countRun(d, it, now)); return "started"; }
  }
  const { out } = await changeSchedules(bucket, uid, email, (d) => queueEvent(d, { hook: w.id, name: w.name, task: jobOf(w), data, at: now, chat }));
  if (out) return "queued";
  await kept("too much was waiting for Mate already");
  await noteInChat(bucket, uid, "Skipped “" + w.name + "”: it happened, but too much was waiting for Mate already.", now, chat);
  return "full";
}
/** News for one watch: its job started, or kept for the person's computer; and the watch over, when once is enough. */
async function told(env, { uid, email, coder, w, data, now, what = "" }) {
  const bucket = env.CODER_BUCKET;
  const local = isLocalChat(w.chat), ready = { id: "e" + crypto.randomUUID().replace(/-/g, "").slice(0, 10), at: now, data: fenced(data) };
  // (One that starts once: whichever news came first has ended it.)
  const first = await change(bucket, uid, email, (l) => { const x = l.find((y) => y.id === w.id); if (!x || x.ended) return false; x.found = now; x.times = (Number(x.times) || 0) + 1; if (!x.again) { x.ended = "found"; x.endedAt = now; } if (local) x.ready = [...(x.ready || []), ready].slice(-READY_MAX); return true; }, now);
  if (first !== true) return "over";
  const how = local ? "ready" : await startOnEvent(env, { uid, email, coder, w, data: ready.data, now });
  // (Its Recents on the Schedule page: the times it told somebody, never the looks.)
  if (["ready", "started", "queued"].includes(how)) await change(bucket, uid, email, (l) => { const x = l.find((y) => y.id === w.id); if (!x) return false; x.alerts = [...(Array.isArray(x.alerts) ? x.alerts : []), { at: now, ...(what ? { what } : {}) }].slice(-ALERTS_KEPT); return true; }, now);
  return how;
}

// ── EVERY MINUTE ──
/** One person's due looks. `mine(w)`: which of them (the cloud's, or one computer's). */
async function lookAll(env, { uid, email }, { coder, fetchFn, now, mine, ctx }) {
  const bucket = env.CODER_BUCKET, out = { looked: 0, found: 0 };
  // PAUSED, OR NEVER on the Permissions page: nothing is looked at. What changed meanwhile is seen at the next look.
  const off = (await permsHere(bucket, uid, await getJson(bucket, "coder/" + uid + "/gloopy/permissions.json", null)))[PERM] === "deny" || (await readSchedules(bucket, uid)).paused === true;
  const over = [];
  // (Taken before looking: two ticks can't both look at the same one.)
  const due = (await change(bucket, uid, email, (l) => {
    const got = [];
    for (const w of l.filter((x) => going(x) && mine(x))) {
      if (w.until <= now) { w.ended = "time"; w.endedAt = now; over.push({ ...w }); continue; }
      if (w.kind === "github" || w.next > now || got.length >= LOOKS_AT_ONCE) continue;
      w.next = now + w.minutes * MIN; if (!off) got.push({ ...w });
    }
    return got.length || over.length || off ? got : false;
  }, now)) || [];
  for (const w of over) if (!isLocalChat(w.chat)) await noteInChat(bucket, uid, "Stopped watching “" + w.name + "”: its time is over.", now, chatOf(w)).catch(() => {});
  await some(due, async (w) => {
    out.looked++;
    const r = await look(env, bucket, uid, w, { fetchFn, now, email, ctx }).catch(() => ({ trouble: "It could not be looked at." }));
    // (What is seen is kept before its job starts, so a start cut off half-way can't start it twice.)
    let still = false;
    await change(bucket, uid, email, (l) => { const x = l.find((y) => y.id === w.id); still = !!x && going(x) && x.rev === w.rev; if (x && r.reads) x.reads = r.reads; if (!still) return !!(x && r.reads); x.checked = now; if (r.trouble) { x.trouble = r.trouble; x.fails = (Number(x.fails) || 0) + 1; return; } delete x.trouble; delete x.fails; Object.assign(x, r.set || {}); }, now);
    if (!still || r.trouble) return;
    if (r.page && (r.news || w.when)) await putJson(bucket, pageKey(uid, w.id), { lines: r.page });
    if (r.news) { out.found++; await told(env, { uid, email, coder, w, data: r.news.data, now, what: r.news.what }); }
  });
  return out;
}
/** From the host's tick: every person with a look due (`only(rec)`: accounts the cloud is open to). */
export async function watchTick(env, { coder, fetchFn = fetch, only, ctx }, now = Date.now()) {
  const bucket = env.CODER_BUCKET, out = { looked: 0, found: 0 };
  await some(await keysUnder(bucket, WATCH_DUE), async ({ key }) => {
    const rec = await getJson(bucket, key, null);
    if (!rec || typeof rec.uid !== "string") { await bucket.delete(key).catch(() => {}); return; }
    if (!(Number(rec.next) <= now) || !only(rec)) return;
    // (A team's place its person left: nothing is looked at for it any more.)
    if (await placeShut(env, rec.uid)) { await bucket.delete(key).catch(() => {}); return; }
    const r = await lookAll(env, rec, { coder, fetchFn, now, ctx, mine: (w) => !isLocalChat(w.chat) }).catch((e) => { console.log("mate watch failed: " + String((e && e.message) || e).slice(0, 200)); return null; });
    if (r) { out.looked += r.looked; out.found += r.found; }
  });
  if (new Date(now).getUTCMinutes() === 11) await dropOldMarks(bucket, now).catch(() => {});
  return out;
}

// ── GITHUB'S NEWS ──
/** What a signed delivery is about: [{ on, number, by, branch, key }], key: the same thing told twice has the same one. */
export function githubNews(event, p) {
  const a = String((p && p.action) || ""), pr = p && p.pull_request, by = String((p && p.sender && p.sender.login) || ""), out = [];
  const add = (on, number, branch, key) => out.push({ on, number: Number(number) || 0, by, branch: String(branch || ""), key: on + " " + key });
  if (event === "pull_request" && pr) {
    const say = (on, key) => add(on, pr.number, pr.head && pr.head.ref, pr.number + " " + key);
    if (a === "opened" || a === "reopened") say("pr_opened", a + " " + (pr.updated_at || ""));
    if (a === "synchronize") say("pr_updated", (pr.head && pr.head.sha) || pr.updated_at);
    if (a === "closed") say(pr.merged ? "pr_merged" : "pr_closed", pr.closed_at || pr.updated_at);
    if (a === "review_requested") say("review", "asked " + (pr.updated_at || ""));
  }
  if (event === "pull_request_review" && a === "submitted" && pr && p.review) add("review", pr.number, pr.head && pr.head.ref, "r" + p.review.id);
  if (event === "pull_request_review_comment" && a === "created" && pr && p.comment) add("comment", pr.number, pr.head && pr.head.ref, "rc" + p.comment.id);
  if (event === "issue_comment" && a === "created" && p.issue && p.comment) add("comment", p.issue.number, "", "c" + p.comment.id);
  if (event === "issues" && a === "opened" && p.issue) add("issue", p.issue.number, "", "i" + p.issue.number);
  const run = p && (p.check_run || p.check_suite || p.workflow_run);
  if (["check_run", "check_suite", "workflow_run"].includes(event) && a === "completed" && run) {
    const s = run.check_suite || {}, sha = run.head_sha, branch = run.head_branch || s.head_branch, n = ((run.pull_requests || [])[0] || {}).number;
    if (["failure", "timed_out"].includes(run.conclusion)) add("ci_failed", n, branch, sha);
    // (One check that passed is not all of them: the suite's own word.)
    if ((event === "check_suite" && run.conclusion === "success") || (event === "check_run" && s.status === "completed" && s.conclusion === "success")) add("ci_passed", n, branch, sha);
  }
  return out;
}
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
/** What Mate is given of it: a few plain facts and the words people wrote, cut short. */
function githubData(event, p) {
  const i = p.pull_request || p.issue || {}, run = p.check_run || p.check_suite || p.workflow_run, words = (p.comment && p.comment.body) || (p.review && p.review.body) || (p.issue && !p.comment && p.issue.body) || (["opened", "reopened"].includes(p.action) && i.body) || "";
  return ["repository: " + p.repository.full_name, "event: " + event + "." + String(p.action || ""), i.number ? "number: " + i.number : "", i.title ? "title: " + String(i.title).slice(0, 300) : "", p.review && p.review.state ? "review: " + p.review.state : "", run ? "check: " + String(run.name || (run.app && run.app.name) || "checks").slice(0, 200) + " " + run.conclusion + "\nbranch: " + String(run.head_branch || (run.check_suite && run.check_suite.head_branch) || "") : "", p.sender ? "by: " + p.sender.login : "", "link: " + String((p.comment && p.comment.html_url) || (p.review && p.review.html_url) || i.html_url || (run && run.html_url) || ""), words ? "\n" + String(words).slice(0, 4000) : ""].filter(Boolean).join("\n");
}
/** A delivery GitHub signed (src/coder-mentions.mjs checked it): each watch of that repository it fits starts its job, once. */
export async function githubForMate(env, { coder, fetchFn = fetch, allowed, delivery = "" }, event, p, now = Date.now()) {
  const bucket = env.CODER_BUCKET, repo = String((p && p.repository && p.repository.full_name) || ""), news = bucket && repo ? githubNews(event, p) : [], out = [];
  if (!news.length || isOwnText((p.comment && p.comment.body) || (p.review && p.review.body) || "")) return out;
  const idx = await getJson(bucket, ghKey(repo), null), keep = [];
  for (const rec of (Array.isArray(idx) ? idx : []).slice(0, 200)) {
    if (await placeShut(env, rec.uid)) continue;
    const l = (await readWatches(bucket, rec.uid, now)).filter((w) => w.kind === "github" && live(w) && same(w.repo, repo));
    if (l.length) keep.push(rec); else continue;
    if ((await permsHere(bucket, rec.uid, await getJson(bucket, "coder/" + rec.uid + "/gloopy/permissions.json", null)))[PERM] === "deny") continue;
    const paused = (await readSchedules(bucket, rec.uid)).paused === true;
    let sees = null;
    for (const w of l) {
      const n = news.find((x) => w.on.includes(x.on) && (!w.number || w.number === x.number) && (!w.by || same(w.by, x.by)) && (!w.branch || same(w.branch, x.branch)) && (!w.text || githubData(event, p).toLowerCase().includes(w.text.toLowerCase())));
      // (All background work paused: one that starts once keeps waiting, and is not used up on news nobody gets.)
      if (!n || w.paused || (paused && !w.again) || w.until <= now || !(isLocalChat(w.chat) || allowed(rec.email))) continue;
      // (Whoever may no longer see the repository hears nothing of it.)
      if (sees === null) sees = await seesRepo(env, bucket, rec.uid, repo, fetchFn);
      if (!sees || !(await firstTime(bucket, w.id + " " + n.key, now)) || (delivery && !(await firstTime(bucket, w.id + " " + delivery, now)))) continue;
      out.push(await told(env, { uid: rec.uid, email: rec.email, coder, w, data: githubData(event, p), now }));
    }
  }
  if (Array.isArray(idx) && idx.length <= 200 && keep.length !== idx.length) { if (keep.length) await putJson(bucket, ghKey(repo), keep); else await bucket.delete(ghKey(repo)).catch(() => {}); }
  return out;
}

// ── SET, CHANGED, STOPPED ──
/** A watch as the page and Mate are shown it. */
export const shownWatch = (w) => ({ ...Object.fromEntries(["id", "name", "task", "kind", "url", "text", "from", "subject", "repo", "number", "by", "branch", "connector", "tool", "minutes", "on", "again", "until", "ended", "trouble", "when", "title", "app"].filter((k) => w[k] !== undefined).map((k) => [k, w[k]])), chat: chatOf(w), words: watchWords(w), every: everyWords(w.minutes), checked: Number(w.checked) || 0, found: Number(w.found) || 0, times: Number(w.times) || 0, ...(w.paused ? { paused: true } : {}), ...(w.rest ? { rest: w.rest } : {}) });
/** And for the page: the times it alerted, newest last. */
const onPage = (w) => ({ ...shownWatch(w), at: Number(w.at) || 0, alerts: Array.isArray(w.alerts) ? w.alerts : [] });
/** The Mates' connectors that can be looked at by themselves: connected, switched on, with a list that only reads and is on Always allow. */
const listsOf = (cs, uid) => cs.filter(canWatch).map((c) => ({ id: c.id, name: c.name, ...badgeOf(uid, c) }));
/** Which of the older kinds are ready to use, for the page's form: { mail: { ok, name } | { ok: false, why } … }. */
async function appsReady(bucket, uid, cs) {
  const out = {};
  for (const k of ["mail", "calendar", "linear", "sentry", "pagerduty"]) { const f = appFor({ kind: k, on: ["new"] }, cs); out[k] = f.error ? { ok: false, why: f.error } : { ok: true, name: f.c.name }; }
  const g = await getJson(bucket, "coder/" + uid + "/github.json", null); out.github = g && g.login ? { ok: true, name: String(g.login) } : { ok: false, why: "Connect GitHub in Plugins first." };
  return out;
}
/**
 * Asked by Mate's tool (its job's pass, or the desktop app) and by the Schedule page: { action: add | edit | pause | resume | remove |
 * list, … }, for the Mate of `chat`. `page`: the owner asks, for any of their Mates. Answers { ok, watch } or { error }.
 */
export async function watchAsk(env, bucket, { uid, email, chat, page = false }, body, { fetchFn = fetch, now = Date.now(), coder = async () => null, ctx } = {}) {
  const b = body && typeof body === "object" ? body : {}, no = (error) => ({ ok: false, error });
  const all = await readWatches(bucket, uid, now), about = (w) => page || chatOf(w) === chat;
  if (!b.action || b.action === "list") { const cs = page ? await connectorsNow(bucket, uid, "mates").catch(() => []) : []; return { ok: true, watches: all.filter(about).map(page ? onPage : shownWatch), ...(page ? { apps: await appsReady(bucket, uid, cs), connectors: listsOf(cs, uid) } : {}) }; }
  const was = b.action === "add" ? null : all.find((w) => w.id === String(b.id || "") && about(w));
  if (b.action !== "add" && !was) return no("Nothing here has that id.");
  if (b.action === "remove") {
    await change(bucket, uid, email, (l) => { const i = l.findIndex((w) => w.id === was.id); if (i < 0) return false; l.splice(i, 1); }, now);
    await bucket.delete(pageKey(uid, was.id)).catch(() => {}); return { ok: true, watch: shownWatch(was) };
  }
  if (b.action === "pause" && was.ended) return no("“" + was.name + "” has ended already. resume starts it again, remove takes it off the list.");
  if (b.action === "resume" && going(was)) return { ok: true, watch: shownWatch(was) };
  if (b.action === "pause") { await change(bucket, uid, email, (l) => { const w = l.find((x) => x.id === was.id); if (!w || w.ended) return false; w.paused = true; }, now); return { ok: true, watch: shownWatch({ ...was, paused: true }) }; }
  if ((await permsHere(bucket, uid, await getJson(bucket, "coder/" + uid + "/gloopy/permissions.json", null)))[PERM] === "deny") return no("“Watch for changes” is set to Never on the Permissions page.");
  if (!["add", "edit", "resume"].includes(b.action)) return no("action is add, list, edit, pause, resume or remove");
  let w;
  try { w = b.action === "resume" ? { ...was, until: was.until > now ? was.until : now + 30 * DAY } : checkWatch(b, { now, okHost, was }); } catch (e) { return no(String((e && e.message) || e)); }
  if (was) w = { ...w, id: was.id, chat: page && b.chat ? b.chat : was.chat, at: was.at, times: was.times, found: was.found, ...Object.fromEntries(["alerts", "reads"].filter((k) => was[k]).map((k) => [k, was[k]])) };
  else w = { ...w, id: "w" + crypto.randomUUID().replace(/-/g, "").slice(0, 10), chat, at: now };
  // ONLY ITS WORDS, ITS TASK OR HOW OFTEN CHANGED (2026-12-26): it goes on from its last look. Looked at afresh, what came since would count as seen.
  const ABOUT = ["url", "text", "on", "from", "subject", "repo", "number", "by", "branch", "connector", "tool", "args", "when"], goesOn = b.action === "edit" && going(was) && ABOUT.every((k) => JSON.stringify(w[k]) === JSON.stringify(was[k]));
  const off = b.action === "edit" && was.paused === true && !was.ended; // (Changed while it is off: it stays off.)
  for (const k of ["paused", "ended", "endedAt", "trouble", "fails", "ready"]) delete w[k];
  // (In the person's own words, and only started again: it goes on from what was last read, so what is still so isn't told twice.)
  const again = !!w.when && b.action === "resume" && !was.untold; let news = null; delete w.untold;
  // (Going on after a pause: what is there now counts as seen, as when it was made.)
  w.at = now; w.rev = now; w.next = now + (w.minutes || 0) * MIN; if (off) w.paused = true;
  const full = (l) => {
    const others = l.filter((x) => live(x) && x.id !== w.id);
    if (others.filter((x) => chatOf(x) === chatOf(w)).length >= WATCHES_PER_MATE) return "One Mate watches at most " + WATCHES_PER_MATE + " things. Stop one first.";
    return w.kind === "page" && others.filter((x) => x.kind === "page").length >= PAGES_MAX ? "At most " + PAGES_MAX + " pages are watched. Stop one first." : "";
  };
  if (full(all)) return no(full(all));
  if (goesOn) { /* nothing to look at: below, onto how it is now */ }
  else if (w.kind === "github") {
    if (!(await seesRepo(env, bucket, uid, w.repo, fetchFn))) return no("Coder can't see " + w.repo + " with your GitHub. Connect GitHub in Plugins, and give Coder's app that repository.");
    await updateJson(bucket, ghKey(w.repo), (d) => [...(Array.isArray(d) ? d : []).filter((x) => x.uid !== uid), { uid, email: String(email || "") }].slice(-200));
  } else {
    // THE FIRST LOOK, NOW: it shows that it works, and what is there counts as seen.
    const r = await look(env, bucket, uid, w, { fetchFn, now, first: !again, email, ctx }).catch(() => ({ trouble: "It could not be looked at." }));
    if (r.reads) w.reads = r.reads;
    // (Read already today, though it can't be used: that counts, so a change that fails again and again can't read without end.)
    if (r.trouble) { if (was && r.reads) await change(bucket, uid, email, (l) => { const x = l.find((y) => y.id === was.id); if (!x) return false; x.reads = r.reads; }, now); return no(r.trouble); }
    if (w.when && was && !again && !r.page && r.set.rest) await bucket.delete(pageKey(uid, w.id)).catch(() => {});
    news = r.news;
    // (So already, but it is off: told when it is turned on, if it is so then.)
    if (news && w.when && w.paused) w.untold = true;
    if (w.kind === "page" && w.on[0] === "appears" && r.has) return no("The page says “" + w.text + "” already.");
    if (w.kind === "page" && w.on[0] === "gone" && !r.has) return no("The page doesn't say “" + w.text + "” now.");
    Object.assign(w, r.set || {}, { checked: now }); if (r.page) await putJson(bucket, pageKey(uid, w.id), { lines: r.page });
  }
  // (The limits once more in the write itself: two set at the same moment can't both be the last one.)
  let bad = "";
  await change(bucket, uid, email, (l) => { const i = l.findIndex((x) => x.id === w.id); bad = full(l) || (was && i < 0 ? "Nothing here has that id." : ""); if (bad) return false; if (goesOn) { const { name, task, minutes, again, until, chat } = w; l[i] = { ...l[i], name, task, again, until, chat, ...(minutes ? { minutes, next: Math.min(l[i].next, now + minutes * MIN) } : {}) }; w = l[i]; } else if (i >= 0) l[i] = w; else l.push(w); }, now);
  if (bad) { if (!was) await bucket.delete(pageKey(uid, w.id)).catch(() => {}); return no(bad); }
  // (In the person's own words, and so already: they are told at once.)
  if (news && w.when && !w.paused) await told(env, { uid, email, coder, w, data: news.data, now, what: news.what });
  return { ok: true, watch: shownWatch(w), ...(news && w.when && !w.paused ? { alerted: true } : {}) };
}
/** A Mate deleted: what it watched goes with it. */
export async function dropWatches(bucket, uid, email, chat) {
  let gone = [];
  if (!(await readWatches(bucket, uid)).some((w) => chatOf(w) === chat)) return;
  await change(bucket, uid, email, (l) => { gone = l.filter((w) => chatOf(w) === chat); for (const w of gone) l.splice(l.indexOf(w), 1); return gone.length ? true : false; });
  for (const w of gone) await bucket.delete(pageKey(uid, w.id)).catch(() => {});
}
/**
 * FOR THE MATES ON ONE COMPUTER, while its app is open (the page asks each minute): `chats`: the ones it has. Their due looks are done,
 * and what is new is handed out once: { events: [{ id, watch, chat, name, text }] }. `took`: the ones whose job began.
 */
export async function watchHere(env, bucket, { uid, email }, { chats = [], took = [] }, { fetchFn = fetch, now = Date.now(), ctx } = {}) {
  const ids = new Set((Array.isArray(chats) ? chats : []).filter(isLocalChat).slice(0, 100)), done = new Set((Array.isArray(took) ? took : []).map(String).slice(0, 100)), mine = (w) => ids.has(w.chat), events = [];
  if (!ids.size) return { ok: true, events, any: false };
  if (done.size) await change(bucket, uid, email, (l) => { let n = 0; for (const w of l.filter(mine)) if (w.ready) { const k = w.ready.filter((e) => !done.has(e.id)); n += w.ready.length - k.length; if (k.length) w.ready = k; else delete w.ready; } return n ? n : false; }, now);
  if ((await readWatches(bucket, uid, now)).some((w) => mine(w) && going(w) && (w.until <= now || (w.kind !== "github" && w.next <= now)))) await lookAll(env, { uid, email }, { fetchFn, now, mine, ctx });
  if ((await readWatches(bucket, uid, now)).some((w) => mine(w) && (w.ready || []).some((e) => !(e.out > now - LEASE_MS)))) await change(bucket, uid, email, (l) => { events.length = 0; for (const w of l.filter(mine)) for (const e of w.ready || []) if (!(e.out > now - LEASE_MS)) { e.out = now; events.push({ id: e.id, watch: w.id, chat: w.chat, name: w.name, text: eventText(w.name, jobOf(w), e.data, e.at, now - e.at > 5 * MIN, howOf(w.id)) }); } }, now);
  return { ok: true, events, any: (await readWatches(bucket, uid, now)).some((w) => mine(w) && (live(w) || w.ready)) };
}
