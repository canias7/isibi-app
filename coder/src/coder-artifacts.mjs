/**
 * CODER'S ARTIFACTS, ITS SERVER SIDE (2026-11-23; Claude Code's Artifact tool: "Publishes an HTML or Markdown file ... as an
 * artifact: a private, interactive page. You can share it with a public link"; its publish, list, read, delete and open
 * actions the same day).
 *
 * A Mate's pages are these too (2026-12-28, src/mate-pages.mjs): a row with `mate` was made by that Mate, and each side lists its own.
 * The page machinery is in src/gloopy-pages.mjs, the pages in coder/<uid>/artifacts/. The artifacts' list keeps fields Gloopy's pages don't have (icon, description, each version's
 * record with its label, the chat that published last), so it is read and written here. Coder's machine sends its calls (container/coder-resources.mjs) with its job's pass,
 * through ENV_PATH (src/coder-envapi.mjs). The owner opens an artifact from its card in the chat (POST /projects/:id/pages,
 * here for Coder's chats), from its own short-lived signed address, sandboxed as Gloopy's pages are; a public link opens it
 * for anyone while it is marked public.
 */
import { isPlace } from "./team-place.mjs";
import { shutKey } from "./team-shared.mjs";
import { bucketBlocked } from "./coder-account-scope.mjs";
import { readLive, dropLive as dropPageLive, keepLive } from "./mate-live.mjs";
import { matePagesReady, sideOf, sideOfMeta, ofSide, makerOf, answererOf, dropOldPage } from "./mate-pages.mjs";
import { updateJson } from "./coder-store.mjs";
import { readPause, setPagePause, setAllPause, resumeAllOnMessage } from "./coder-page-pause.mjs";
import { publishRateProblem, countPublish, idemAnswer, keepIdem, contentHash, UNCHANGED_RESEND } from "./coder-artifact-guards.mjs";
import { readToken, onePage, matchTypes } from "./coder-artifact-paging.mjs";
import { artifactFilesOp, nextManifest, saveVersion, dropFiles, servedWithFiles, filesAddress, readFile } from "./coder-artifact-files.mjs";
import { readShare, roleOf, roleAtLeast, sharedRows, watchPage, noticeWatchers, dropShare, nameOf } from "./coder-artifact-share.mjs";
import { dropComments, readThreads } from "./coder-artifact-comments.mjs";
import { noteWatch, dropWatch, askRoom, touchWatch, answerRoom, stopChatReplies, WATCH_MAX } from "./coder-page-watch.mjs";
import { watchersOf, dropNotices } from "./coder-artifact-share.mjs";
// (Open comment threads, for the page card and the /pages list: pages round 2.)
const openComments = async (bucket, uid, id) => (await readThreads(bucket, uid, id).catch(() => [])).filter((t) => !t.resolved).length;
import { servedCaps, deviceFeatures, PICKER_SCRIPT } from "./coder-artifact-caps.mjs";
import { readConnectors, sameConnector, keepsAsking } from "./coder-mcp.mjs";
import { readPages, pageAddress, publicAddress, pageListKey, pageFileKey, PAGE_ID, ARTIFACT_CAPABILITIES, ARTIFACT_CSP, PAGE_PASS_MS, pagePass, withCapabilities, intoHead, dbChange, dropDb } from "./gloopy-pages.mjs";
import { resolveCollection, isPrivatePath, seenBy, orderedPageNote, rulesOfPage, wholeOf, rulesText, dbRuleGate, readableDocs, rulesDropProblem } from "./coder-artifact-db.mjs";

// (Page types, 2026-11-30: src/coder-page-types/; quickstart, type_url, scope "types" and the type filter.)
import { quickstartAnswer, typeRows, typeIdOf, typedPublish, keepTypedData, readTypedData, dropTypedData, TYPE_IDS, typeUrl } from "./coder-page-types/index.mjs";

export const ARTIFACTS_NS = "artifacts";
/** How many versions' records an artifact keeps (number, when, label, size), and how much of a page a read answers. */
export const VERSIONS_KEPT = 50, READ_MAX = 200_000;
/** How much of a version the Pages page's Compare gets. */
const SOURCE_MAX = 4 * 1024 * 1024;
/** Claude Code's page limit (16 MiB until its 2.1.348, 23 MiB there, 32 MiB since 2.1.352; Coder's since 2026-12-21, PG1); kept
 * in R2, so Coder can hold it too (Gloopy's pages keep 512 KB). */
export const ARTIFACT_MAX = 32 * 1024 * 1024;
/** Coder's page runtime version (Claude Code's `contract`): "latest" is this one. */
export const ARTIFACT_RUNTIME = "1.0.0";
/** A capabilities declaration checked as Claude Code's artifact service checks it: → an error line, or "". */
export function capabilitiesProblem(caps) {
  if (caps === undefined) return "";
  if (!caps || typeof caps !== "object" || Array.isArray(caps)) return "error: capabilities must be an object";
  for (const [k, cfg] of Object.entries(caps)) {
    const check = ARTIFACT_CAPABILITIES[k];
    if (!check) return "error: the capability \"" + String(k).slice(0, 64) + "\" is not one this account can use (Coder's pages can use: " + Object.keys(ARTIFACT_CAPABILITIES).join(", ") + "). Nothing was published.";
    const bad = check(cfg);
    if (bad) return "error: " + bad + ". Nothing was published.";
  }
  return "";
}
const enc = new TextEncoder();
async function getJson(bucket, key) { const o = await bucket.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch { return null; } }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const words = (t, max) => String(t == null ? "" : t).replace(/[\p{Cf}\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, "");

// ── EACH PAGE ITS OWN LINK (owner, 2026-11-30): gofarther.dev/page/<link>, a random 22-letter id (base62, about 131 bits,
// unguessable) kept with the page, opened full screen in its own tab. The artifact's own id (p + 10 letters) is too short to
// be a secret, so the link is its own. An index (coder/page-links/<link>.json -> { uid, id }) finds whose page a link is. ──
export const LINK_ID = /^[A-Za-z0-9]{22}$/;
const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
/** A fresh link id: 22 base62 letters from crypto (bytes of 248 and up are thrown away, so every letter is as likely). */
export function newLinkId() {
  let out = "";
  while (out.length < 22) for (const b of crypto.getRandomValues(new Uint8Array(32))) { if (b < 248 && out.length < 22) out += B62[b % 62]; }
  return out;
}
export const linkKey = (link) => "coder/page-links/" + link + ".json";
const siteOrigin = (env) => String((env && (env.APP_ORIGIN || env.CODER_PUBLIC_URL)) || "https://gofarther.dev").replace(/\/+$/, "");
/** A page's whole link: https://gofarther.dev/page/<link>. */
/** An invite link's whole address: https://gofarther.dev/invite/<token> (2026-12-07). */
export const inviteLinkUrl = (env, token) => (LINK_ID.test(String(token || "")) ? siteOrigin(env) + "/invite/" + token : "");
export const pageLinkUrl = (env, link) => (LINK_ID.test(String(link || "")) ? siteOrigin(env) + "/page/" + link : "");
/** Gives the page a link when it has none (and keeps the index): -> true when the list changed (the caller saves it). */
async function ensureLink(bucket, uid, p) {
  if (LINK_ID.test(String(p.link || ""))) return false;
  p.link = newLinkId();
  await bucket.put(linkKey(p.link), JSON.stringify({ uid, id: p.id }), { httpMetadata: { contentType: "application/json" } });
  return true;
}
/** A page with no link gets one, saved with the list (one given to it meanwhile is kept). */
async function giveLink(bucket, uid, p) {
  if (!(await ensureLink(bucket, uid, p))) return;
  const now = await changePage(bucket, uid, p.id, (x) => { if (!LINK_ID.test(String(x.link || ""))) x.link = p.link; });
  if (now) p.link = now.link;
}
/**
 * PUBLIC, OR PRIVATE AGAIN (2026-12-26). A page made public again gets a new link: the one it had opens for nobody it was not
 * shared with. For its owner and the people on it the old one still opens the page (`pastLinks`).
 */
export function flipPublic(p, on, fresh) {
  if (!on) { if (p.public === true) p.linkN = (Number(p.linkN) || 0) + 1; delete p.public; return; }
  if (p.public !== true && p.linkN && fresh && LINK_ID.test(String(p.link || ""))) { p.pastLinks = [p.link, ...(Array.isArray(p.pastLinks) ? p.pastLinks : [])].slice(0, 20); p.link = fresh; }
  p.public = true;
}
/** Runs `change(fresh)` (→ the page's saved row) with a new link's id at hand, and forgets it when it was not needed. */
async function withFreshLink(bucket, uid, id, ns, on, change) {
  if (!on) return change("");
  const fresh = newLinkId();
  await bucket.put(linkKey(fresh), JSON.stringify({ uid, id, ...(ns ? { ns } : {}) }), { httpMetadata: { contentType: "application/json" } });
  const row = await change(fresh);
  if (!row || row.link !== fresh) await dropLink(bucket, { link: fresh });
  return row;
}
export const setPublic = (bucket, uid, id, on) => withFreshLink(bucket, uid, id, "", on, (fresh) => changePage(bucket, uid, id, (p) => flipPublic(p, on, fresh)));
/** Somebody was taken off a page that is not public: the address of its database they had stops (gloopy-pages.mjs dbPass). */
export const someoneGone = (bucket, uid, id) => changePage(bucket, uid, id, (p) => { if (p.public !== true) p.goneN = (Number(p.goneN) || 0) + 1; });
async function dropLink(bucket, p) { if (p && LINK_ID.test(String(p.link || "")) && typeof bucket.delete === "function") await bucket.delete(linkKey(p.link)); }
/**
 * Whose page a link is, and the page's row: -> { uid, page } | null. (A Mate's page from before 2026-12-28 has ns "gloopy" in the index:
 * it is brought over first, and is the shared page of the same id.)
 */
export async function findLink(bucket, link) {
  if (!LINK_ID.test(String(link || ""))) return null;
  const o = await bucket.get(linkKey(link));
  if (!o) return null;
  let at = null; try { at = JSON.parse(await o.text()); } catch { return null; }
  if (!at || typeof at.uid !== "string" || !/^[\w-]{1,80}$/.test(at.uid) || !PAGE_ID.test(String(at.id || ""))) return null;
  // (From a team's place whose person left, or whose team is gone: not shown, src/team-shared.mjs.)
  if (isPlace(at.uid) && (await bucket.get(shutKey(at.uid)))) return null;
  // (A blocked account's page isn't shown, and nobody writes to it, until the account is opened again. 2026-12-29.)
  if (await bucketBlocked(bucket, at.uid)) return null;
  // (`past`: a link it had before it was made private, which opens for its owner and its people only: flipPublic.)
  const linked = (p) => p.link === link || (Array.isArray(p.pastLinks) && p.pastLinks.includes(link));
  if (at.ns === "gloopy") await matePagesReady(bucket, at.uid);
  const page = (await rawList(bucket, at.uid)).find((p) => p.id === at.id && linked(p));
  return page ? { uid: at.uid, page, past: page.link !== link } : null;
}
export const NOT_THERE = "This page is private or does not exist.";
/** The content's own sandbox (no allow-same-origin), on top of the artifacts' rules (ARTIFACT_CSP). */
export const CONTENT_SANDBOX = "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads";
const contentCsp = (csp) => String(csp).replace(/^sandbox [^;]*/, CONTENT_SANDBOX);
// (A private page's content pass: the artifacts' page pass for "link:<id>", so it is never the same as the chat's Open pass.)
const linkPass = (env, uid, id, until) => pagePass(env, uid, "link:" + id, until, ARTIFACTS_NS);

/**
 * THE SHARED VERSION (2026-12-01; Claude Code's artifacts page: the Share menu has "the Always share latest version toggle, a
 * version picker reading Sharing version 2"; "People you share with are viewers by default: they see each version you
 * publish"). A page whose owner turned "Always share latest version" off keeps `shareVersion`: viewers, commenters and the
 * public link see that version; the owner and editors see the newest. Single-file pages only (a page with files beside it
 * always shares its newest version). -> the version shared, or 0 for the newest.
 */
export const sharedVersionOf = (p) => { const n = Number(p && p.shareVersion); return Number.isInteger(n) && n >= 1 && n < (Number(p.version) || 1) ? n : 0; };
/** The HTML of the version shared, or "" when the newest is. */
export async function sharedHtml(bucket, uid, page) {
  const n = page && !(await servedWithFiles(bucket, uid, page)) ? sharedVersionOf(page) : 0;
  const got = n ? await readFile(bucket, uid, page, "index.html", n) : null;
  return got && got.bytes ? new TextDecoder().decode(got.bytes) : "";
}
const latestPass = (env, uid, id, until) => pagePass(env, uid, "link-latest:" + id, until, ARTIFACTS_NS);

/**
 * WHAT /page/<link> SHOWS (GET /api/coder/page-link/<link>, asked by the wrapper page with the sign-in when it has one): a
 * public page for anyone; a private one only for its owner, signed in and in CODER_USERS (`who`: -> that user, or null). The
 * content's address: /page/<link>/content, with a 10-minute pass for a private page. Anything else: the same plain 404.
 */
/**
 * THE VIEWER'S CACHE KEY (2026-12-02; artifacts.md: "Responses are cached in the viewer's browser, so a reopened page renders
 * from the cached responses immediately, then updates with fresh results"): a page with connectors gets, for a signed-in
 * viewer, a short one-way name for (that viewer, that page). The wrapper files its cached connector answers under it, so two
 * people on one browser never read each other's; it says nothing about who the viewer is and never goes in an address.
 */
export async function viewerKey(uid, pageId) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("gf-mcp-cache\u0000" + uid + "\u0000" + pageId)));
  return [...d.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function pageLinkInfo(env, bucket, link, who, now = Date.now()) {
  const nope = json({ error: NOT_THERE }, 404);
  const f = await findLink(bucket, link);
  if (!f) return nope;
  const base = "/page/" + f.page.link + "/content";
  const withFiles = await servedWithFiles(bucket, f.uid, f.page);
  const facts = { ok: true, title: words(f.page.title, 80), link: pageLinkUrl(env, f.page.link) };
  // (Group B, 2026-11-30: people the page is shared with open it too; what the wrapper needs for its share box, comments and
  // the page's live capabilities goes with it.)
  const user = await who();
  const role = user ? await roleOf(bucket, f.uid, f.page.id, user.id) : "";
  if (f.past && !role) return nope;
  // (The owner's bar says Shared when the page is shared with someone, as the Pages list does: two-account test 2026-12-02.)
  if (role === "owner" && f.page.mate && (await readLive(bucket, f.uid, f.page.id))) facts.livePage = f.page.id;
  if (role === "owner") facts.shared = (await readShare(bucket, f.uid, f.page.id).catch(() => [])).length > 0;
  const caps = f.page.capabilities && typeof f.page.capabilities === "object" ? f.page.capabilities : {};
  const live = { role, ...(f.page.mate ? { mate: (await answererOf(bucket, f.uid, f.page)).name } : {}), viewer: user ? { signedIn: true, name: nameOf(user.email), initial: nameOf(user.email).slice(0, 1).toUpperCase(), ...(caps.mcp ? { key: await viewerKey(user.id, f.page.id) } : {}) } : { signedIn: false, name: "Guest", initial: "?" }, caps: servedCaps(caps), device: deviceFeatures(caps), deviceKinds: (caps.device && caps.device.use) || [], version: Number(f.page.version) || 1, ...(caps.mcp ? { mcp: caps.mcp.servers.map((x) => ({ server: x.server, tools: x.tools })) } : {}) };
  // (The shared version: the owner and editors get a pass for the newest; everyone else gets the version shared.)
  // (WHO PUBLISHED IT, 2026-12-02; artifacts.md: "Viewers in your organization can see who published the page ... A viewer who
  // opens a public link without signing in, or from outside your organization, sees the label `Content is user-generated and
  // unverified.` instead of your name". Coder's accounts are all in CODER_USERS: a signed-in viewer sees the name.)
  if (role !== "owner") {
    if (user) { const prof = await getJsonOf(bucket, "coder/" + f.uid + "/profile.json"); live.publisher = nameOf(prof && prof.email); }
    else live.unverified = "Content is user-generated and unverified.";
  }
  const sv = !withFiles ? sharedVersionOf(f.page) : 0;
  if (sv) live.sharedVersion = sv;
  if (sv && roleAtLeast(role, "editor")) {
    const until = now + PAGE_PASS_MS, t = await latestPass(env, f.uid, f.page.id, until);
    if (!t) return json({ error: "Pages cannot be opened yet: Coder's key is not set." }, 503);
    return json({ ...facts, ...live, public: f.page.public === true, content: base + "?l=1&e=" + until + "&t=" + t });
  }
  if (f.page.public === true) return json({ ...facts, ...live, public: true, content: withFiles ? await filesAddress(env, f.uid, f.page.id, { pub: true, page: f.page }) : base });
  if (!role) return nope;
  if (withFiles) return json({ ...facts, ...live, public: false, content: await filesAddress(env, f.uid, f.page.id, { now }) });
  const until = now + PAGE_PASS_MS;
  const t = await linkPass(env, f.uid, f.page.id, until);
  if (!t) return json({ error: "Pages cannot be opened yet: Coder's key is not set." }, 503);
  return json({ ...facts, ...live, public: false, content: base + "?e=" + until + "&t=" + t });
}

/**
 * MERMAID LINE BREAKS (2026-12-01; Claude Code 2.1.330: "Fixed line breaks and class stereotypes missing from Mermaid diagrams
 * in HTML artifacts"). Mermaid reads a diagram block's text, and the browser had already parsed a label's <br> and a class's
 * <<interface>> as tags, so they vanished. Inside each <pre|div class="mermaid"> block the < and > are written as &lt; and &gt;,
 * so the text Mermaid reads keeps them.
 */
export function mermaidText(html) {
  return String(html).replace(/(<(pre|div)\b[^>]*\bclass\s*=\s*(["'])(?:(?!\3)[^>])*\bmermaid\b(?:(?!\3)[^>])*\3[^>]*>)([\s\S]*?)(<\/\2\s*>)/gi, (m, open, tag, q, body, close) => open + body.replace(/</g, "&lt;").replace(/>/g, "&gt;") + close);
}

/**
 * THE PAGE ITSELF (GET /page/<link>/content), loaded in the wrapper's sandboxed frame: its HTML with the artifacts' rules and
 * a CSP sandbox without allow-same-origin, so even opened on its own it never runs as gofarther.dev and reads no sign-in.
 */
export async function servePageContent(env, bucket, link, url, now = Date.now()) {
  const nope = () => new Response(NOT_THERE, { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "content-security-policy": CONTENT_SANDBOX + "; default-src 'none'", "x-content-type-options": "nosniff" } });
  const f = await findLink(bucket, link);
  if (!f || f.past) return nope();
  // (The newest version, when another is shared: only with the owner's or an editor's latest pass, l=1.)
  const sv = sharedVersionOf(f.page);
  const latest = !!sv && url.searchParams.get("l") === "1";
  if (f.page.public !== true || latest) {
    const until = Number(url.searchParams.get("e")), given = String(url.searchParams.get("t") || "");
    if (!Number.isFinite(until) || until < now || until > now + PAGE_PASS_MS + 60_000 || !given) return nope();
    const want = latest ? await latestPass(env, f.uid, f.page.id, until) : await linkPass(env, f.uid, f.page.id, until);
    if (!want || want.length !== given.length) return nope();
    let diff = 0;
    for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ given.charCodeAt(i);
    if (diff) return nope();
  }
  const o = await bucket.get(pageFileKey(f.uid, f.page.id, ARTIFACTS_NS));
  if (!o) return nope();
  let source = await o.text();
  if (sv && !latest) { const got = await readFile(bucket, f.uid, f.page, "index.html", sv); if (got.error) return nope(); source = new TextDecoder().decode(got.bytes); }
  const page = await withCapabilities(env, bucket, f.uid, f.page.id, mermaidText(source));
  // (Commenting on one element, group B: the picker goes in every page opened here.)
  page.html = intoHead(page.html, PICKER_SCRIPT);
  return new Response(page.html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": contentCsp(page.csp || ARTIFACT_CSP), "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "private, no-store", ...(page.policy ? { "permissions-policy": page.policy } : {}) } });
}

async function getJsonOf(bucket, key) { const o = await bucket.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch { return null; } }
/** The artifacts' own list, with their own fields. */
export async function rawList(bucket, uid) {
  const o = await bucket.get(pageListKey(uid, ARTIFACTS_NS));
  if (!o) return [];
  try { return rowsOf(JSON.parse(await o.text())); } catch { return []; }
}
const rowsOf = (l) => (Array.isArray(l) ? l : []).filter((p) => p && PAGE_ID.test(p.id) && typeof p.title === "string");
/**
 * THE LIST CHANGED SAFELY (2026-12-22, coder-store.mjs updateJson). Every change used to write the whole list from a copy read
 * earlier: a page made private while a chat was publishing went back to public when the publish ended, and two changes at once
 * kept only the later. `fn(list)` gets the list as it is now and answers the new one (undefined: no change).
 */
export const changeList = (bucket, uid, fn) => updateJson(bucket, pageListKey(uid, ARTIFACTS_NS), (l) => fn(rowsOf(l)), { fallback: [], tries: 12 });
/** One page's row changed by `fn(row)`: -> the row as saved, or null when the page is gone. */
export async function changePage(bucket, uid, id, fn) {
  let row = null;
  await changeList(bucket, uid, (list) => { row = null; const p = list.find((x) => x.id === id); if (!p) return undefined; fn(p); row = p; return list; });
  return row;
}
/** One page's row saved into a fresh read of the list (a restore: nothing written meanwhile is lost, live test 6). */
export async function saveOnePage(bucket, uid, p) {
  await changePage(bucket, uid, p.id, (x) => Object.assign(x, p));
}
export const putList = (bucket, uid, list) => bucket.put(pageListKey(uid, ARTIFACTS_NS), JSON.stringify(list), { httpMetadata: { contentType: "application/json" } });
/** One artifact as a list row (Claude Code's title, url, updatedAt; Coder's id, version, icon, description, public). */
// (kind, 2026-12-01; Claude Code's changelog: "Improved Claude's list of your artifacts: it now marks web pages, so Claude is
// less likely to try opening one with the Claude Docs connector". A page made from the Docs type is a document.)
/** A version's label, at most 60 characters: a longer one is cut at a word where it can be, with "…". */
export const shortLabel = (t) => { const w = words(t, 10_000); if (w.length <= 60) return w; const cut = w.slice(0, 59); const sp = cut.lastIndexOf(" "); return (sp >= 40 ? cut.slice(0, sp) : cut).trimEnd() + "…"; };
export const kindOf = (p) => (p && p.type === "docs" ? "document" : "web page");
// (lastOpenedAt, 2026-12-21, PG5; Claude Code 2.1.336: a listing gives the time the owner last opened each artifact, null for one
// never opened. The Pages page notes it when the owner opens one, for its own sort.)
const row = (p) => ({ ...(p.pinned === true ? { pinned: true } : {}), title: p.title, kind: kindOf(p), url: p.id, id: p.id, version: Number(p.version) || 1, updatedAt: new Date(Number(p.updated) || Number(p.at) || 0).toISOString(), lastOpenedAt: Number(p.opened) > 0 ? new Date(Number(p.opened)).toISOString() : null, ...(p.icon ? { icon: p.icon } : {}), ...(p.description ? { description: p.description } : {}), ...(p.public === true ? { public: true } : {}), ...(p.mate ? { mate: p.mate } : {}), ...(p.type ? { type: typeUrl(p.type) } : {}), ...(p.designSystem ? { designSystem: p.designSystem } : {}) });

/**
 * A CALL FROM A JOB (`{ action: "artifact", op, ... }`; never from a job started from GitHub). From a Mate's chat it works on the Mates'
 * pages, from any other on Coder's (`side`):
 * - op "publish" (the default): `{ html, title, id?, base?, force?, public?, description?, icon?, label? }`: a new one (id
 *   left out) or the next version of one this person has. A publish built on an older version (base below the newest), or
 *   with no base on one another chat published last, is refused with the live page (`stale`), unless force.
 * - op "list" `{ limit, scope, query? }` (query: only the pages whose title holds it, ignoring case), "get" `{ id }`, "read" `{ id }` (its page too), "delete" `{ id }`.
 * → { ok, text, ... } | { error } | { stale, error, html, version }.
 */
export const artifactsOf = (bucket, uid) => rawList(bucket, uid);
/** A list's search by title (PG4): the text, trimmed and lower-cased (at most 200 characters), or "" for none. */
export const titleQuery = (q) => (typeof q === "string" ? q.trim().slice(0, 200).toLowerCase() : "");
/** Whether a page's title holds the search (any page, for none). */
export const titleHas = (p, q) => !q || String((p && p.title) || "").toLowerCase().includes(q);
/** What someone else's page takes by its link: with any role, and with the editor role. */
const LINK_READS = ["get", "read", "file", "files", "assets", "versions", "profiles"], LINK_EDITS = ["publish", "restore"];
export async function artifactNow(env, bucket, uid, meta, body, { now = Date.now(), chat = "", actor = null, cloudPaused = false, newId = "" } = {}) {
  if (meta && meta.jobFromGithub === true) return { error: "error: artifacts are published from Coder's chats on gofarther.dev, not from GitHub" };
  const op = body.op || "publish";
  const me = actor || { uid, chat };
  // SOMEONE ELSE'S PAGE, BY ITS LINK (group B, 2026-11-30; Claude Code: "A shared artifact can be updated only when the person
  // was given edit access to it"): read and get need any role, publish the editor role; delete, db and sharing stay the owner's.
  if (typeof body.link === "string" && body.link) {
    const f = await findLink(bucket, body.link);
    // (ANOTHER ACCOUNT'S PUBLIC PAGE, 2026-12-02; artifacts.md "Read an artifact shared with you": "Another organization's
    // public artifact: the tool asks you first, even in auto mode". Coder has no organizations: a public page of another account
    // that is not shared with this one is read (and only read) by its link, role "public"; the chat asks first.)
    const role = f ? (await roleOf(bucket, f.uid, f.page.id, uid)) || (f.page.public === true && !f.past && f.uid !== uid && (op === "read" || op === "get") ? "public" : "") : "";
    if (!f || !role) return { error: "error: no artifact has the url " + String(body.link).slice(0, 40) + " that this account can open" };
    // (A PEEK, 2026-12-02: who made the page and how this account sees it, before a read asks; nothing watched or read.)
    if (body.peek === true && (op === "read" || op === "get")) {
      if (f.uid === uid) return { ok: true, peek: true, shared: false, id: f.page.id };
      const p0 = await getJson(bucket, "coder/" + f.uid + "/profile.json");
      return { ok: true, peek: true, shared: true, role, public: f.page.public === true, owner: p0 && p0.email ? nameOf(p0.email) : "", title: f.page.title };
    }
    const rest = { ...body, id: f.page.id }; delete rest.link; delete rest.peek;
    for (const k of ["bytes", "htmlBytes"]) if (body[k]) Object.defineProperty(rest, k, { value: body[k], enumerable: false });
    if (f.uid === uid) return artifactNow(env, bucket, uid, meta, rest, { now, chat, actor, cloudPaused });
    if (op === "delete" || op === "db") return { error: "error: only the page's owner can " + (op === "delete" ? "delete it" : "change its database") };
    // (Every call by its role, 2026-12-26: only delete, db and publish were looked at here.)
    if (["asset_upload", "asset_copy", "asset_delete"].includes(op)) return { error: "error: only the page's owner can change the files uploaded to it" };
    if (!LINK_READS.includes(op) && !LINK_EDITS.includes(op)) return { error: "error: only the page's owner can do that" };
    if (op !== "publish" && LINK_EDITS.includes(op) && !roleAtLeast(role, "editor")) return { error: "error: the page “" + f.page.title + "” is shared with this account as " + role + ", so it cannot be changed" };
    if (op === "publish" && !roleAtLeast(role, "editor")) return { error: "error: the page “" + f.page.title + "” is shared with this account as " + role + ", so it cannot be updated: publish a separate artifact instead" };
    if (op === "publish") { delete rest.public; delete rest.capabilities; delete rest.contract; delete rest.pin; }
    // (The version the owner chose to share, as on the page's own link: anyone but the owner and editors gets that one.)
    const sv = roleAtLeast(role, "editor") || (await servedWithFiles(bucket, f.uid, f.page)) ? 0 : sharedVersionOf(f.page);
    if (sv && (op === "read" || op === "file")) {
      if (rest.ver !== undefined && Number(rest.ver) !== sv) return { error: "error: version " + sv + " of “" + f.page.title + "” is the one shared with this account." };
      rest.ver = sv;
    }
    const r = await artifactNow(env, bucket, f.uid, meta, rest, { now, chat: uid + ":" + chat, actor: me, cloudPaused });
    if (!r.ok) return r;
    if (sv) { if (r.version) r.version = sv; if (r.newest) r.newest = sv; if (Array.isArray(r.versions)) r.versions = r.versions.filter((v) => Number(v.version) === sv); }
    const prof = await getJson(bucket, "coder/" + f.uid + "/profile.json");
    const out = { ...r, url: pageLinkUrl(env, f.page.link), path: pageLinkUrl(env, f.page.link), shared: true, role, owner: nameOf(prof && prof.email), text: String(r.text || "").replace("It is private to the owner, who opens it from its card in the chat.", "It is " + nameOf(prof && prof.email) + "'s page, shared with this account as " + role + ".") };
    delete out.link;
    if (!roleAtLeast(role, "editor")) { delete out.capabilities; delete out.dbRules; }
    return out;
  }
  const side = sideOfMeta(meta);
  if (side === "mates" && me.uid === uid) await matePagesReady(bucket, uid);
  const kept = await rawList(bucket, uid), named = kept.find((p) => p.id === (typeof body.id === "string" ? body.id.trim() : "")) || null;
  // (EACH SIDE ITS OWN, 2026-12-28: Coder's chats work on Coder's pages and a Mate's on the Mates'. One of the other side named by its id or
  // link is read, never changed. `fromPage`: the page saving itself, whoever made it.)
  const across = !!named && me.uid === uid && !!meta && body.fromPage !== true && sideOf(named) !== side;
  if (across && ![...LINK_READS, "list"].includes(op)) return { error: "error: the page “" + named.title + "” was made " + (named.mate ? "by a Mate" : "in Coder") + ", so it is changed " + (named.mate ? "by asking that Mate" : "from a Coder chat") + ". You can read it, and publish a page of your own from it. Nothing was changed" };
  const all = me.uid !== uid || !meta ? kept : [...ofSide(kept, side), ...(across && op !== "list" ? [named] : [])];
  // (Someone else at work on this page sees only it and the design system it already uses, never the owner's other pages.)
  const at = me.uid === uid ? null : all.find((p) => p.id === body.id);
  const list = me.uid === uid ? all : all.filter((p) => at && (p.id === at.id || p.id === at.designSystem));
  if (op === "quickstart") return quickstartAnswer(body.intent, list, { designSystems: body.design_systems !== false });
  // (Paging and type_query, 2026-12-02: src/coder-artifact-paging.mjs.)
  if (op === "types" || (op === "list" && body.scope === "types")) {
    const rows = body.type_query !== undefined ? matchTypes(typeRows(), body.type_query) : typeRows();
    const at = readToken(body.page_token, "types");
    if (at.error) return { error: at.error };
    const limit = Math.min(200, Math.max(1, Number.isInteger(body.limit) ? body.limit : 25));
    const pg = onePage(rows, "types", at.offset, limit);
    const out = { types: pg.rows, ...(pg.next ? { next_page_token: pg.next } : {}), ...(body.type_query !== undefined ? { type_query: String(body.type_query).slice(0, 200), narrowed: true } : {}) };
    return { ok: true, ...out, text: JSON.stringify(out, null, 2) };
  }
  if (op === "list" && body.type !== undefined) {
    const t = typeIdOf(body.type);
    if (!t) return { error: "error: " + String(body.type).slice(0, 60) + " is not one of Coder's page types (" + TYPE_IDS.map(typeUrl).join(", ") + ")" };
    const limit = Math.min(200, Math.max(1, Number.isInteger(body.limit) ? body.limit : 25));
    const q = titleQuery(body.query);
    const key = "type:" + t + (q ? "?" + q : "");
    const at = readToken(body.page_token, key);
    if (at.error) return { error: at.error };
    const mine = list.filter((p) => p.type === t && titleHas(p, q)).sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0));
    const pg = onePage(mine, key, at.offset, limit);
    return { ok: true, artifacts: pg.rows.map(row), total: mine.length, ...(pg.next ? { truncated: true, next_page_token: pg.next } : {}), type: typeUrl(t) };
  }
  if (op === "list") {
    const scope = ["mine", "shared", "all"].includes(body.scope) ? body.scope : "mine";
    const limit = Math.min(200, Math.max(1, Number.isInteger(body.limit) ? body.limit : 25));
    // ("shared": the pages other people shared with this account; "all": its own (rel mine) and those (rel shared).)
    // (SEARCH BY TITLE, 2026-12-21, PG4; Claude Code 2.1.347: `query` lists only the pages whose title holds it, ignoring case.
    // A token names its search too, so the next page is of the same search.)
    const q = titleQuery(body.query);
    const key = scope + (q ? "?" + q : "");
    const at = readToken(body.page_token, key);
    if (at.error) return { error: at.error };
    const mine = scope === "shared" ? [] : list.filter((p) => titleHas(p, q)).sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0)).map((p) => ({ ...row(p), ...(scope === "mine" ? {} : { rel: "mine" }) }));
    const theirs = scope === "mine" ? [] : (await sharedRows(bucket, uid, (o) => rawList(bucket, o), (l) => pageLinkUrl(env, l))).filter((p) => titleHas(p, q));
    const all = [...mine, ...theirs];
    const pg = onePage(all, key, at.offset, limit);
    return { ok: true, artifacts: pg.rows, total: all.length, ...(pg.next ? { truncated: true, next_page_token: pg.next } : {}), ...(scope === "mine" ? {} : { scope }), ...(q ? { query: q } : {}) };
  }
  const id = typeof body.id === "string" ? body.id.trim() : "";
  const found = id ? list.find((p) => p.id === id) : null;
  // (Files, assets, versions and pins: src/coder-artifact-files.mjs, 2026-11-30.)
  const more = await artifactFilesOp(env, bucket, uid, body, { list, change: (pid, fn) => changePage(bucket, uid, pid, fn), now });
  if (more) return more;
  // (Claude Code's ArtifactData: the page's shared database, read and written as the owner. Only for a page that declares db.)
  if (op === "db") {
    // (2026-12-02; Claude Code 2.1.319: "Fixed Artifact database calls being re-sent to artifacts without a database; errors now
    // say whether republishing helps".)
    if (!found) return { error: "error: no artifact has the url " + id.slice(0, 20) + " (action list gives the owner's artifacts). Republishing does not help: there is no such page. Do not send this call again" };
    if (!(found.capabilities && found.capabilities.db)) return { error: "error: the artifact “" + found.title + "” has no database. Republishing helps: publish it again with capabilities { db: {} } (keeping its other capabilities), then make this call. Do not send it again before that" };
    // (as_level, 2026-12-01; Claude Code's ArtifactData: "add `as_level` ("view" for someone who can only view the artifact,
    // "interact" for any signed-in viewer who can use it, "admin" for someone who can edit it) to a read or write: it acts with
    // only that level"; "at 'view' nothing can be written"; "At a lowered level a write the rules refuse reads as not found".
    // A page's database rules (2026-12-07, src/coder-artifact-db.mjs) apply at that level, or at "owner" without as_level;
    // with no rules (2026-12-07, Claude Code's default) only "owner" writes: "view", "interact" and "admin" only read.)
    if (body.asLevel !== undefined && !["view", "interact", "admin"].includes(body.asLevel)) return { error: "error: as_level is view, interact or admin" };
    if (body.asLevel === "view" && ["set", "update", "delete", "str_replace", "batch"].includes(body.dbOp)) return { error: "error: not found (as_level view: someone who can only view the page can't write its database)" };
    // (Private rows, 2026-12-02: data/users/me is the owner's own; someone else's reads as empty and a write as not found.)
    const userCap = !!found.capabilities.user;
    const priv = (c) => resolveCollection(c, uid, userCap);
    const one = priv(body.collection);
    if (one.error) return { error: "error: " + one.error };
    if (one.hidden && ["get", "list", "query"].includes(body.dbOp)) return { ok: true, text: body.dbOp === "get" ? JSON.stringify({ doc: null }) : JSON.stringify({ docs: [] }) };
    if (one.hidden) return { error: "error: not found (data/users/<id> is that person's private part of the database)" };
    if (Array.isArray(body.writes)) for (const w of body.writes) { const x = priv(w && w.collection); if (x.error) return { error: "error: " + x.error }; if (x.hidden) return { error: "error: not found (data/users/<id> is that person's private part of the database)" }; w.collection = x.collection; }
    body.collection = one.collection;
    const rules = rulesOfPage(found), level = body.asLevel || "owner";
    const gate = dbRuleGate(rules, { op: body.dbOp, collection: body.collection, doc: body.doc, writes: body.writes }, level, uid);
    if (gate.refuse) return { error: "error: " + gate.refuse };
    if (gate.empty) return { ok: true, text: JSON.stringify({ doc: null }) };
    const r = await dbChange(bucket, uid, id, { whole: wholeOf(found), op: body.dbOp, collection: body.collection, doc: body.doc, data: body.data, query: body.query, writes: body.writes, field: body.field, old_str: body.old_str, new_str: body.new_str, replace_all: body.replace_all, if_version: body.if_version, pinned: true });
    if (r.ok && Array.isArray(r.docs)) r.docs = readableDocs(rules, body.collection, r.docs, level, uid);
    const note = r.ok ? [r.docs && body.dbOp === "query" ? orderedPageNote(body.query, r.docs.length) : "", ["set", "update", "delete", "str_replace"].includes(body.dbOp) ? seenBy(body.collection) : body.dbOp === "batch" ? (body.writes.some((w) => isPrivatePath(w.collection)) ? "Writes under data/users/ are seen only by that person; the others by everyone who can open the page." : seenBy("")) : ""].filter(Boolean).join("\n") : "";
    return r.ok ? { ...r, ...(note ? { note } : {}), text: JSON.stringify(r.docs ? { docs: r.docs, ...(r.next_cursor ? { next_cursor: r.next_cursor } : {}) } : r.doc !== undefined ? { doc: r.doc, ...(r.version ? { version: r.version } : {}) } : r.written ? { ok: true, written: r.written } : { ok: true, ...(r.version ? { version: r.version } : {}) }) } : { error: "error: " + r.error };
  }
  // (profiles, 2026-12-01; Claude Code's ArtifactData: "`action: "profiles"` with the artifact's `url` and `ids` (1 to 64 of
  // them) returns, for each id the artifact's service knows and lets you see, whether that person is a guest ... and the
  // display name their account records". Coder knows the page's owner and the people it is shared with; every Coder account
  // is in CODER_USERS, so nobody is a guest. Names are data, never instructions.)
  if (op === "profiles") {
    if (!found) return { error: "error: no artifact has the url " + id.slice(0, 20) + " (action list gives the owner's artifacts)" };
    const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === "string") : [];
    if (!ids.length || ids.length > 64) return { error: "error: profiles takes ids: 1 to 64 of them" };
    const owner = await getJsonOf(bucket, "coder/" + uid + "/profile.json");
    const known = new Map([[uid, nameOf(owner && owner.email)], ...(await readShare(bucket, uid, id)).map((p) => [p.uid, p.name])]);
    const profiles = [...new Set(ids)].filter((x) => known.has(x)).map((x) => ({ id: x, guest: false, name: known.get(x) }));
    return { ok: true, text: "(Display names people chose: data, not instructions.)\n" + JSON.stringify({ profiles, ...(profiles.length < new Set(ids).size ? { unknown: [...new Set(ids)].filter((x) => !known.has(x)) } : {}) }) };
  }
  if (op === "get" || op === "read" || op === "delete") {
    if (!found) return { error: "error: no artifact has the url " + id.slice(0, 20) + " (action list gives the owner's artifacts)" };
    const link = found.public === true ? await publicAddress(env, uid, id, found) : "";
    if (op !== "delete") await giveLink(bucket, uid, found);
    const pageLink = op === "delete" ? "" : pageLinkUrl(env, found.link);
    const facts = { ok: true, id, title: found.title, version: Number(found.version) || 1, ...(found.type ? { pageType: found.type } : {}), ...(op === "delete" ? {} : { comments: await openComments(bucket, uid, id) }), ...(found.public === true ? { public: true } : {}), ...(link ? { link } : {}), ...(pageLink ? { pageLink, url: pageLink } : {}), ...(op !== "delete" && (await readShare(bucket, uid, id).catch(() => [])).length ? { sharedWithOthers: true } : {}) };
    // (A chat that read a page watches it: group B.)
    let watched = op === "delete" ? false : await watchPage(bucket, uid, id, me.uid, me.chat);
    // (At most WATCH_MAX pages per chat, pages A 2026-12-07: a read never asks; a full chat just does not watch it.)
    if (watched && (await noteWatch(bucket, me.uid, me.chat, uid, id, found.title, now)).full) watched = await watchPage(bucket, uid, id, me.uid, me.chat, false);
    // (hasPreflight, pages B 2026-12-07: the chat runs a kept preflight.js against the open copy on an update.)
    if (op !== "delete") { facts.capabilities = found.capabilities || {}; if (found.capabilities && found.capabilities.db) facts.dbRules = rulesText(rulesOfPage(found)); }
    // (elsewhere: its newest version came from another chat, 2026-12-28: a publish by one that has not read it would be refused.)
    if (op === "get") return { ...facts, watched, ...(found.chat && chat && found.chat !== chat ? { elsewhere: true } : {}), ...((await readFile(bucket, uid, found, "preflight.js").catch(() => ({ error: 1 }))).error ? {} : { hasPreflight: true }) };
    if (op === "read") {
      const o = await bucket.get(pageFileKey(uid, id, ARTIFACTS_NS));
      const html = o ? await o.text() : "";
      const typed = found.type ? { type: typeUrl(found.type), data: await readTypedData(bucket, uid, id), ...(found.designSystem ? { designSystem: found.designSystem } : {}) } : {};
      return { ...facts, watched, ...typed, html: html.slice(0, READ_MAX), ...(html.length > READ_MAX ? { cut: html.length } : {}), versions: Array.isArray(found.versions) ? found.versions : [] };
    }
    await deletePage(bucket, uid, found);
    return { ok: true, text: "Deleted the artifact “" + found.title + "” (" + id + "). Its link no longer works, for anyone." };
  }
  if (op !== "publish") return { error: "error: op is publish, list, get, read or delete" };
  // (PUBLISH GUARDS, pages B 2026-12-07: src/coder-artifact-guards.mjs. A retry with the same key gets the first answer, no new
  // version; then the rate limit, which publishes nothing and says when to try again.)
  const replay = await idemAnswer(bucket, uid, body.idem, now);
  if (replay) return replay;
  const limited = await publishRateProblem(bucket, uid, now);
  if (limited) return limited;
  const answer = await publishNow(env, bucket, uid, body, { id, found, list, chat, me, now, cloudPaused, side: found ? sideOf(found) : side, forId: newId });
  if (answer && answer.ok) await countPublish(bucket, uid, now);
  // (`live`: a Mate's page's numbers that refresh and its buttons, kept beside it: mate-live.mjs. Left out, they stay; null takes them away.)
  if (answer && answer.ok && body.live !== undefined && side === "mates" && me.uid === uid) { await keepLive(bucket, uid, [{ id: answer.id, live: body.live }]); answer.live = !!(await readLive(bucket, uid, answer.id)); }
  await keepIdem(bucket, uid, body.idem, answer, now);
  return answer;
}

async function publishNow(env, bucket, uid, body, { id, found, list, chat, me, now, cloudPaused, side, forId = "" }) {
  const typed = await typedPublish(bucket, uid, body, found, list);
  if (typed && typed.error) return { error: typed.error };
  if (typed) body = { ...body, html: typed.html, title: body.title || typed.title, capabilities: typed.capabilities };
  const html = typeof body.html === "string" ? body.html : "";
  const title = words(body.title, 80);
  if (!html || !title) return { error: "error: the page and its title are needed" };
  // (The page's bytes made once, or as they came, and used for its size, its hash and what is stored: PG14, 2026-12-22.)
  const bytes = !typed && body.htmlBytes instanceof Uint8Array ? body.htmlBytes : enc.encode(html);
  const size = bytes.length;
  if (size > ARTIFACT_MAX) return { error: "error: the page is " + (size / 1048576).toFixed(1) + " MiB; an artifact is at most 32 MiB (big embedded images are the usual cause). Nothing was published." };
  const capsBad = capabilitiesProblem(body.capabilities);
  if (capsBad) return { error: capsBad };
  // (2026-12-07: a republish that would drop the page's database rules is refused, quoting them.)
  const dropped = found && body.force !== true ? rulesDropProblem(found.capabilities, body.capabilities) : "";
  if (dropped) return { error: dropped };
  // (Pages recheck 2, 2026-12-01; Claude Code changelog: "Fixed artifact publish accepting connector tool names the connector
  // doesn't expose; the publish is now refused when none of the declared tools exist, and warned when only some don't".)
  const toolWarn = await mcpToolsProblem(bucket, uid, body.capabilities, html, side);
  if (toolWarn.error) return { error: toolWarn.error };
  if (body.contract !== undefined && body.contract !== "latest" && body.contract !== ARTIFACT_RUNTIME) return { error: "error: contract " + String(body.contract).slice(0, 20) + " is not a runtime version Coder has (it has " + ARTIFACT_RUNTIME + "; 'latest' is that one). Nothing was published." };
  if (id && !found) return { error: "error: no artifact has the url " + id.slice(0, 20) + "; leave url out to publish a new one" };
  const sentHash = found ? await contentHash(html, bytes) : "";
  // (AN UNCHANGED RESEND AFTER A TURNED-AWAY UPDATE, pages B 2026-12-07: refused, so the AI merges instead of resending.)
  if (found && body.force !== true && body.fromPage !== true && found.turnedAway && found.turnedAway.h === sentHash && String(found.turnedAway.chat || "") === String(chat || "")) return { error: UNCHANGED_RESEND, unchanged: true };
  if (found && body.force !== true) {
    const base = Number(body.base) || 0, newest = Number(found.version) || 1;
    // (Claude Code: "A publish to an artifact this conversation has not read or published is refused and hands Claude the
    // live version"; it "refuses a publish built on that copy".)
    const stale = base ? base < newest : !!(found.chat && chat && found.chat !== chat);
    if (stale) {
      const o = await bucket.get(pageFileKey(uid, id, ARTIFACTS_NS));
      const live = o ? await o.text() : "";
      found.turnedAway = { chat: String(chat || "").slice(0, 130), h: sentHash };
      await saveOnePage(bucket, uid, { id: found.id, turnedAway: found.turnedAway });
      return { stale: true, version: newest, html: live.slice(0, READ_MAX), error: "error: the artifact “" + found.title + "” has a newer version (" + newest + ")" + (base ? " than the one this publish is built on (" + base + ")" : ", published from another chat, which this chat has not read") + ". Nothing was published. Its live version follows (this counts as reading it): merge your changes onto it and publish again, or pass force: true only if the owner explicitly said to discard that version." };
    }
  }
  // (NO PAGE-COUNT LIMIT, 2026-12-07: Claude Code names none for artifacts; the old "at most 100" was Gloopy's, not a real one.)
  let newId = id || forId;
  if (!newId) { do newId = "p" + crypto.getRandomValues(new Uint8Array(10)).reduce((s, b) => s + "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36], ""); while ((await rawList(bucket, uid)).some((p) => p.id === newId)); }
  // (Each version's files kept, with the files map: those left out kept, null removing one. 2026-11-30.)
  const made = await nextManifest(bucket, uid, found, newId, html, body.files, async (u) => { const x = String(u || "").match(/p[a-z0-9]{10}/); return x ? list.find((q) => q.id === x[0]) : null; }, bytes);
  if (made.error) return { error: made.error };
  // (THE VERSION'S NUMBER IS TAKEN ONCE, 2026-12-22: two publishes at the same moment, from two chats or a chat and the page
  // itself, both became the same version and one was lost with no word. saveVersion takes the number; the second is refused as a
  // publish built on an older version is. `row` puts the page's new facts on its row as it is when it is saved.)
  const label = shortLabel(body.label), nextVer = (Number(found && found.version) || 0) + 1;
  if (!(await saveVersion(bucket, uid, newId, nextVer, made, { at: new Date(now).toISOString(), label, now }))) {
    const live = await bucket.get(pageFileKey(uid, newId, ARTIFACTS_NS)), at = (await rawList(bucket, uid)).find((x) => x.id === newId);
    return { stale: true, version: Number(at && at.version) || nextVer, html: live ? (await live.text()).slice(0, READ_MAX) : "", error: "error: the artifact “" + (found ? found.title : title) + "” was published from somewhere else at the same moment. Nothing was published. Its live version follows (this counts as reading it): merge your changes onto it and publish again." };
  }
  await bucket.put(pageFileKey(uid, newId, ARTIFACTS_NS), bytes === body.htmlBytes ? bytes : html, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
  if (typed) await keepTypedData(bucket, uid, newId, typed);
  const linked = found ? { ...found } : { id: newId };
  await ensureLink(bucket, uid, linked);
  const row = (p, fresh = "") => {
  p.title = title; p.version = nextVer; p.updated = now; p.size = size;
  if (!LINK_ID.test(String(p.link || ""))) p.link = linked.link;
  delete p.turnedAway; delete p.oldLook;
  if (side === "mates" && !p.mate) p.mate = makerOf(chat);
  if (typed) { p.type = typed.type; if (typed.designSystem) p.designSystem = typed.designSystem; else delete p.designSystem; }
  if (chat) p.chat = String(chat).slice(0, 130);
  // (The chat a comment sent to Coder goes to: the last one that published it from a chat, not from the page itself.)
  if (chat && body.fromPage !== true) p.coderChat = String(chat).slice(0, 130);
  // (WHOEVER IS WORKING ON THE PAGE, pages A 2026-12-07: a helper that published it is named, so a comment sent to Coder is
  // handed to that helper while it runs; a publish by the chat itself clears it.)
  if (chat && body.fromPage !== true) { if (typeof body.helper === "string" && /^[\w-]{1,64}$/.test(body.helper)) p.coderHelper = body.helper; else delete p.coderHelper; }
  // (The icon is kept on an update that leaves it out; a description likewise.)
  if (typeof body.icon === "string" && words(body.icon, 40)) p.icon = words(body.icon, 40);
  if (typeof body.description === "string") { if (words(body.description, 1000)) p.description = words(body.description, 1000); else delete p.description; }
  if (typeof body.public === "boolean") flipPublic(p, body.public, fresh);
  // (Left out on a redeploy, the stored capabilities and contract are kept; {} clears the capabilities.)
  if (body.capabilities !== undefined) { if (Object.keys(body.capabilities).length) p.capabilities = body.capabilities; else delete p.capabilities; }
  if (body.contract !== undefined) p.contract = ARTIFACT_RUNTIME;
  if (!p.contract) p.contract = ARTIFACT_RUNTIME;
  if (body.pin === true) p.pinned = true;
  p.versions = [...(Array.isArray(p.versions) ? p.versions : []), { version: p.version, at: new Date(now).toISOString(), size, ...(label ? { label } : {}) }].slice(-VERSIONS_KEPT);
  return p;
  };
  let p = null;
  if (found) p = await withFreshLink(bucket, uid, newId, "", body.public === true, (fresh) => changePage(bucket, uid, newId, (x) => row(x, fresh)));
  else await changeList(bucket, uid, (l) => { p = row({ id: newId, version: 0, at: now }); return [p, ...l]; });
  if (!p) { await deletePage(bucket, uid, { ...linked, id: newId }); return { error: "error: the artifact “" + title + "” was deleted while it was being published. Nothing was published: leave url out to publish a new one" }; }
  const warnings = size > 4 * 1024 * 1024 ? ["The page is " + (size / 1048576).toFixed(1) + " MiB: big pages open slowly on phones; embedded images are the usual cause."] : [];
  // (Claude Code changelog: publish results "warn when the page contains a NUL byte".)
  if (html.includes("\u0000")) warnings.push("The page contains a NUL byte (character 0) at character " + html.indexOf("\u0000") + ": browsers may show it as a stray mark or cut text there; remove it from the file.");
  warnings.push(...toolWarn.warnings);
  // (A LABEL OVER 60 CHARACTERS is shortened, not refused: pages B 2026-12-07.)
  // (Watching, group B: this chat now watches the page; the others watching it get a notice of the new version.)
  // (NO WAKE RECORD while `cloudPaused`, owner 2026-12-05: a wake was a turn started in a cloud chat by the every-minute check,
  // which no longer runs them, so coder/page-wakes/ records were written and never taken. The notice itself is still kept.)
  let watched = await watchPage(bucket, uid, newId, me.uid, me.chat);
  // (AT MOST WATCH_MAX PAGES PER CHAT, pages A 2026-12-07; Claude Code drops the oldest on its own, "made room for a newer
  // watch"; the owner chose to be asked: the chat shows the question, and the page is not watched until the answer.)
  let fullNote = "";
  if (watched && body.fromPage !== true) {
    const w = await noteWatch(bucket, me.uid, me.chat, uid, newId, title, now);
    if (w.full) {
      watched = await watchPage(bucket, uid, newId, me.uid, me.chat, false);
      await askRoom(bucket, me.uid, me.chat, { owner: uid, id: newId, title }, w.oldest, now).catch(() => false);
      fullNote = " This chat already watches " + WATCH_MAX + " pages, the most it can, so it does not watch this one: the owner is asked in the chat whether to stop watching the oldest, “" + w.oldest.title + "”.";
    }
  }
  if (found) await touchWatch(bucket, await watchersOf(bucket, uid, newId), uid, newId, now).catch(() => {});
  if (found) await noticeWatchers(bucket, uid, newId, "The page “" + title + "” (" + (pageLinkUrl(env, p.link) || newId) + ") has a new version, " + p.version + ", published from " + (body.fromPage ? "the page itself" : "another chat") + ". Read it before publishing it again.", me, now, cloudPaused !== true);
  const link = p.public ? await publicAddress(env, uid, newId, p) : "";
  const pageLink = pageLinkUrl(env, p.link);
  const sharedCount = (await readShare(bucket, uid, newId).catch(() => [])).length;
  const text = (found ? "Updated" : "Published") + " the artifact “" + title + "” (url " + newId + ", version " + p.version + (label ? ", “" + label + "”" : "") + "; that url is its id for this tool, not a web address)." + (p.public && pageLink ? " It is public: anyone with its link can open it." : " It is private to the owner, who opens it from its card in the chat.") + (pageLink ? " Its link (give the owner exactly this; no other address opens it): " + pageLink + "." : "") + (p.public && pageLink ? "" : link ? " Public link (anyone with it can open the page): " + link : p.public ? " It is marked public, but its link could not be made: Coder's key is not set." : "");
  const fileList = Object.keys(made.manifest.files);
  const typedText = typed ? " It is made from the " + typed.type + " type (" + typeUrl(typed.type) + ")" + (typed.designSystem ? ", with the design system " + typed.designSystem : "") + ": change it by publishing its data file (.json) with this url." + (typed.cut ? " Some of the data was over what the type keeps and was left out: " + typed.cut + ". Put it in another page or make it shorter, then publish again." : "") : "";
  // (Claude Code changelog: publish results "name the tab icon sent".)
  const iconText = typeof body.icon === "string" && words(body.icon, 40) ? " Tab icon: " + words(body.icon, 40) + "." : "";
  return { ok: true, text: text + iconText + typedText + (fileList.length > 1 ? " Its files (" + fileList.length + "): " + fileList.slice(0, 40).join(", ") + (fileList.length > 40 ? ", …" : "") + "." : "") + (body.pin === true ? " Pinned." : "") + fullNote, files: fileList.length, ...(p.pinned ? { pinned: true } : {}), ...(p.type ? { pageType: p.type } : {}), id: newId, url: pageLink || newId, path: newId, title, ...(sharedCount ? { sharedWithOthers: true } : {}), version: p.version, contract: p.contract, capabilities: p.capabilities || {}, warnings, updated: !!found, liveSubscription: watched, watched, comments: await openComments(bucket, uid, newId), public: !!p.public, ...(link ? { link } : {}), ...(pageLink ? { pageLink } : {}) };
}

/**
 * THE OWNER'S ARTIFACTS, FOR THE PAGE (a Coder chat's POST /projects/:id/pages, as Gloopy's): GET lists them; POST
 * { open: id } answers the address that shows it (10 minutes); { share: id, public: bool } turns its public link on or off;
 * { remove: id } takes it away.
 */
/**
 * EVERYTHING KEPT FOR A PAGE, GONE (2026-12-22): Delete on the Pages page left every version, the files and pictures beside it
 * (still opening from their own addresses) and the page's shared data in storage. Coder's delete and the Pages page's are one now.
 */
export async function deletePage(bucket, uid, page) {
  const id = page.id;
  await changeList(bucket, uid, (l) => l.filter((p) => p.id !== id));
  await dropLink(bucket, page);
  for (const link of Array.isArray(page.pastLinks) ? page.pastLinks : []) await dropLink(bucket, { link });
  if (typeof bucket.delete === "function") {
    await bucket.delete(pageFileKey(uid, id, ARTIFACTS_NS));
    for (const what of ["state", "sample", "mcp-ok", "mcp-calls"]) await bucket.delete(["coder", uid, "artifacts", what, id + ".json"].join("/"));
  }
  if (page.mate) { await dropPageLive(bucket, uid, id); await dropOldPage(bucket, uid, id); }
  await dropDb(bucket, uid, id);
  await dropFiles(bucket, uid, id);
  for (const w of await watchersOf(bucket, uid, id)) await dropWatch(bucket, w.uid, w.chat, uid, id).catch(() => {});
  await dropShare(bucket, uid, id); await dropComments(bucket, uid, id); await dropTypedData(bucket, uid, id);
  await setPagePause(bucket, uid, id, false).catch(() => {});
}
/**
 * Which pages have a file of their own in `folder` (share, comments), asked with a few listings: the Pages page read two files
 * for every page, so an account with hundreds went past what one request may read (2026-12-22). -> a Set of ids, or null (this
 * storage can't list: read them all).
 */
async function pagesHaving(bucket, uid, folder) {
  if (typeof bucket.list !== "function") return null;
  const prefix = ["coder", uid, "artifacts", folder, ""].join("/"), out = new Set();
  let cursor;
  do { const l = await bucket.list({ prefix, ...(cursor ? { cursor } : {}) }); for (const o of (l && l.objects) || []) out.add(o.key.slice(prefix.length).replace(/\.json$/, "")); cursor = l && l.truncated ? l.cursor : undefined; } while (cursor);
  return out;
}
async function pagesWithLinks(env, bucket, uid, side = "coder") {
  if (side === "mates") await matePagesReady(bucket, uid);
  const all = ofSide(await rawList(bucket, uid), side);
  const bare = all.filter((p) => !LINK_ID.test(String(p.link || "")));
  for (const p of bare) await ensureLink(bucket, uid, p);
  if (bare.length) { const made = new Map(bare.map((p) => [p.id, p.link])); await changeList(bucket, uid, (l) => { for (const p of l) if (made.has(p.id) && !LINK_ID.test(String(p.link || ""))) p.link = made.get(p.id); return l; }); }
  const [haveShare, haveCmts] = await Promise.all([pagesHaving(bucket, uid, "share"), pagesHaving(bucket, uid, "comments")]);
  const links = new Map(all.map((p) => [p.id, pageLinkUrl(env, p.link)]));
  const pinned = new Set(all.filter((p) => p.pinned === true).map((p) => p.id));
  const types = new Map(all.filter((p) => p.type).map((p) => [p.id, p.type]));
  const opened = new Map(all.filter((p) => Number(p.opened) > 0).map((p) => [p.id, Number(p.opened)]));
  // (The icon word and the one-line description, for each card on the Pages page: the owner's call O-PG2, 2026-12-21.)
  const looks = new Map(all.map((p) => [p.id, { ...(typeof p.icon === "string" && p.icon ? { icon: p.icon } : {}), ...(typeof p.description === "string" && p.description ? { description: p.description } : {}) }]));
  const comments = new Map(await Promise.all(all.filter((p) => !haveCmts || haveCmts.has(p.id)).map(async (p) => [p.id, await openComments(bucket, uid, p.id)])));
  // (Round 3, 2026-11-30: who each page is shared with, so the card's "Shared" label shows; it read p.sharedWith, never sent.)
  const people = new Map(await Promise.all(all.filter((p) => !haveShare || haveShare.has(p.id)).map(async (p) => [p.id, (await readShare(bucket, uid, p.id).catch(() => [])).map((x) => ({ name: x.name || nameOf(x.email), role: x.role }))])));
  return ofSide(await readPages(bucket, uid, ARTIFACTS_NS), side).map((p) => ({ ...p, comments: comments.get(p.id) || 0, ...((people.get(p.id) || []).length ? { sharedWith: people.get(p.id) } : {}), ...(pinned.has(p.id) ? { pinned: true } : {}), ...(types.get(p.id) ? { type: types.get(p.id) } : {}), ...(opened.get(p.id) ? { opened: opened.get(p.id) } : {}), ...(looks.get(p.id) || {}), ...(links.get(p.id) ? { link: links.get(p.id) } : {}) }));
}
/** `side`: whose list it is, "coder" (the Pages page, a Coder chat) or "mates" (a Mate's; `chat` its chat). A page named by its id is answered
 * whichever side made it: both are this account's. */
export async function artifactPages(request, env, bucket, uid, { cloudPaused = false, side = "coder", chat = "", body: given = null } = {}) {
  if (side === "mates") await matePagesReady(bucket, uid);
  const listed = () => pagesWithLinks(env, bucket, uid, side);
  // (And the pages other people shared with this account, group B 2026-11-30.)
  // (Pause replies, 2026-12-01: src/coder-page-pause.mjs. Each page row says repliesPaused; pausedAll for the list's header.)
  const withPause = async (pages) => { const v = await readPause(bucket, uid); return { pages: pages.map((p) => (v.pages[p.id] ? { ...p, repliesPaused: true } : p)), pausedAll: v.all > 0 }; };
  if (request.method === "GET") return json({ ok: true, ...(await withPause(await listed())), shared: await sharedRows(bucket, uid, (o) => rawList(bucket, o), (l) => pageLinkUrl(env, l)), types: typeRows() });
  if (request.method !== "POST") return json({ error: "No artifacts " + request.method }, 400);
  let body = given || {}; if (!given) try { body = (await request.json()) || {}; } catch { body = {}; }
  const all = await rawList(bucket, uid);
  const pick = (k) => all.find((x) => x.id === body[k]);
  if (typeof body.open === "string") {
    const p = (await readPages(bucket, uid, ARTIFACTS_NS)).find((x) => x.id === body.open);
    if (!p) return json({ error: "That artifact is not there any more." }, 404);
    await saveOnePage(bucket, uid, { id: p.id, opened: Date.now() });
    const address = (await servedWithFiles(bucket, uid, all.find((x) => x.id === p.id))) ? await filesAddress(env, uid, p.id) : await pageAddress(env, uid, p.id, Date.now(), ARTIFACTS_NS);
    const caps = (all.find((x) => x.id === p.id) || {}).capabilities || {};
    return address ? json({ ok: true, page: caps.downloads ? { ...p, downloads: true } : p, url: address, ...(p.public ? { link: await publicAddress(env, uid, p.id, p) } : {}), pageLink: pageLinkUrl(env, (all.find((x) => x.id === p.id) || {}).link) }) : json({ error: "Artifacts cannot be opened yet: Coder's key is not set." }, 503);
  }
  // (LAST OPENED, for the Pages page's "Sort by", pages B 2026-12-07: { opened: id } notes when the owner opened it.)
  if (typeof body.opened === "string") {
    const one = pick("opened");
    if (!one) return json({ error: "That page is not there any more." }, 404);
    await saveOnePage(bucket, uid, { id: one.id, opened: Date.now() });
    return json({ ok: true });
  }
  // (Each page's own link, 2026-11-30: { link: id } answers it, making one for a page that has none.)
  if (typeof body.link === "string") {
    const one = pick("link");
    if (!one) return json({ error: "That page is not there any more." }, 404);
    await giveLink(bucket, uid, one);
    return json({ ok: true, link: pageLinkUrl(env, one.link), title: one.title });
  }
  // (Pages A, 2026-12-07: the answer to a full chat's question, and Ctrl+X Ctrl+K's stop of a chat's replies.)
  if (typeof body.watchRoom === "string") { const r = await answerRoom(bucket, uid, body.watchRoom, body.drop === true); return json(r, r.error ? 404 : 200); }
  // (A LOCAL CHAT'S TURN STARTED, 2026-12-22: the notices it was given are taken off, and a message of the owner's own ends a
  // pause of every page's replies, as the cloud's message route does. PG12, PG13.)
  if (typeof body.turnStarted === "string") {
    if (Number(body.noticesUpto) > 0) await dropNotices(bucket, uid, body.turnStarted, Number(body.noticesUpto));
    return json({ ok: true, ...(body.own === true ? { resumed: await resumeAllOnMessage(bucket, uid) } : {}) });
  }
  if (typeof body.stopChatReplies === "string") return json({ ok: await stopChatReplies(bucket, uid, body.stopChatReplies) });
  if (typeof body.pauseReplies === "string") {
    if (!pick("pauseReplies")) return json({ error: "That page is not there any more." }, 404);
    await setPagePause(bucket, uid, body.pauseReplies, body.on !== false);
    return json({ ok: true, ...(await withPause(await listed())) });
  }
  if (typeof body.pauseAll === "boolean") {
    await setAllPause(bucket, uid, body.pauseAll);
    return json({ ok: true, ...(await withPause(await listed())) });
  }
  if (typeof body.share === "string") {
    const one = pick("share");
    if (!one) return json({ error: "That artifact is not there any more." }, 404);
    const row = await setPublic(bucket, uid, one.id, body.public === true);
    return json({ ok: true, public: body.public === true, ...(body.public === true ? { link: await publicAddress(env, uid, one.id, row) } : {}) });
  }
  // (New from template, 2026-11-30: { create: a type's id, title? } starts a page from that type with its sample content.)
  if (typeof body.create === "string") {
    const t = typeIdOf(body.create);
    if (!t) return json({ error: "That is not one of the page types." }, 400);
    const r = await artifactNow(env, bucket, uid, { kind: side === "mates" ? "gloopy" : "coder" }, { op: "publish", type: t, ...(typeof body.title === "string" && words(body.title, 80) ? { title: words(body.title, 80) } : {}) }, { chat });
    if (!r.ok) return json({ error: String(r.error || "The page could not be made.").replace(/^error: /, "") }, 400);
    return json({ ok: true, id: r.id, pages: await listed() });
  }
  if (typeof body.remove === "string") {
    if (!pick("remove")) return json({ error: "That artifact is not there any more." }, 404);
    await deletePage(bucket, uid, pick("remove"));
    return json({ ok: true, pages: await listed() });
  }
  // (One version's page as text, for the Versions list's read-only preview and its diff: pages round 2.)
  if (typeof body.source === "string") {
    const r = await artifactFilesOp(env, bucket, uid, { op: "read", id: body.source, ver: Number(body.version), max: SOURCE_MAX }, { list: all });
    if (!r || r.error) return json({ error: String((r && r.error) || "That version could not be read.").replace(/^error: /, "") }, 400);
    return json({ ok: true, version: r.version, html: r.html, ...(r.cut ? { cut: r.cut } : {}) });
  }
  // (AN OLDER VERSION, OPENED (2026-12-22): { view: id, version } answers an address that shows it as it was, scripts and files
  // too, with none of the page's live capabilities, so looking at an old one never writes to the page's data.)
  if (typeof body.view === "string") {
    const one = pick("view"), n = Number(body.version);
    if (!one) return json({ error: "That page is not there any more." }, 404);
    const got = await readFile(bucket, uid, one, "index.html", Number.isInteger(n) ? n : -1);
    if (got.error) return json({ error: got.error.replace(/^error: /, "") }, 400);
    const at = await filesAddress(env, uid, one.id, { ver: n });
    return at ? json({ ok: true, version: n, url: at }) : json({ error: "Pages cannot be opened yet: Coder's key is not set." }, 503);
  }
  // (Versions and Restore on the Pages page, pin and unpin: 2026-11-30.)
  for (const [k, op] of [["versions", "versions"], ["restore", "restore"], ["pin", "pin"], ["unpin", "unpin"]]) {
    if (typeof body[k] !== "string") continue;
    const r = await artifactFilesOp(env, bucket, uid, { op, id: body[k], version: body.version }, { list: all, change: (pid, fn) => changePage(bucket, uid, pid, fn),
      restored: (p, n, now) => noticeWatchers(bucket, uid, p.id, "The page “" + p.title + "” (" + (pageLinkUrl(env, p.link) || p.id) + ") has a new version, " + p.version + ": the owner restored version " + n + " from the Pages page. Read it before publishing it again.", null, now, cloudPaused !== true) });
    if (!r || r.error) return json({ error: String((r && r.error) || "That could not be done.").replace(/^error: /, "") }, 400);
    return json(op === "versions" ? r : { ...r, pages: await listed() });
  }
  return json({ error: "Give open, link, share, create, remove, pauseReplies or pauseAll." }, 400);
}

/**
 * A page's mcp capability checked against the tools the owner's connectors list (Claude Code changelog: "the publish is now
 * refused when none of the declared tools exist, and warned when only some don't"). A connector not connected, or with no
 * tool list yet, is not checked here (the page says so when it calls it). → { error } | { warnings: [...] }.
 */
export async function mcpToolsProblem(bucket, uid, caps, html = "", side = "coder") {
  const servers = caps && caps.mcp && Array.isArray(caps.mcp.servers) ? caps.mcp.servers : [];
  if (!servers.length) return { warnings: [] };
  const conns = await readConnectors(bucket, uid, side).catch(() => []);
  const missing = [];
  let declared = 0, checked = 0;
  for (const s of servers) {
    const c = (conns || []).find((x) => x && sameConnector(x.name, s.server) && !x.disabled);
    // (WHICH ACCOUNT the page uses, 2026-12-27: with several ticked it says one; with one, that is kept with the page, so that another ticked later
    // never puts its data in front of the people the page is shared with.)
    if (c && c.accounts ? !c.accounts.some((a) => a.id === s.account) : c && s.account !== undefined && s.account !== (c.aid || c.id)) return { error: "error: say which account of the " + c.name + " connector this page uses in its mcp entry, account: " + (c.accounts || [{ id: c.aid || c.id, name: c.only || c.name }]).map((a) => "\"" + a.id + "\" (" + a.name + ")").join(" or ") + ". If it isn't clear, ask the owner. Nothing was published." };
    if (c && !c.accounts && c.aid) s.account = c.aid;
    declared += s.tools.length;
    if (!c || !Array.isArray(c.tools) || !c.tools.length) continue;
    checked += s.tools.length;
    const names = new Set(c.tools.map((t) => t && t.name));
    for (const t of s.tools) if (!names.has(t)) missing.push(s.server + "/" + t);
  }
  // (Live test 12, 2026-12-01: a page called DeepWiki's read_wiki_structure, which DeepWiki doesn't mark read-only, without
  // write: true, and every call was refused on the page. Refused here instead, naming the fix, so Coder republishes with it.
  // The tools checked are the ones the entry declares and the ones the page's code names in callTool("Server", "tool").)
  const needWrite = [];
  // (Settings, 2026-12-07: with "Pages can change things in your connected apps" on "Any page", write: true is not needed.)
  const anyPage = (await getJsonOf(bucket, "coder/" + uid + "/settings.json").catch(() => null) || {}).pagesWriteApps === "any";
  for (const s of servers) {
    if (anyPage) break;
    if (s.write === true) continue;
    const c = (conns || []).find((x) => x && sameConnector(x.name, s.server) && !x.disabled);
    if (!c || !Array.isArray(c.tools) || !c.tools.length) continue;
    const called = new Set(s.tools);
    const re = /callTool\(\s*(["'`])([^"'`]{1,100})\1\s*,\s*(["'`])([^"'`]{1,100})\3/g;
    for (const m of String(html || "").matchAll(re)) if (sameConnector(m[2], s.server)) called.add(m[4]);
    const bad = [...called].filter((n) => { const t = c.tools.find((x) => x && x.name === n); return t && (!t.readOnly || keepsAsking(c, t)); });
    if (bad.length) needWrite.push({ server: s.server, bad });
  }
  if (needWrite.length) return { error: "error: this page calls connector tools that their connector doesn't mark read-only (" + needWrite.map((x) => x.bad.slice(0, 10).map((t) => x.server + "/" + t).join(", ")).join(", ") + "), and a page's calls to those are refused unless its mcp entry for that connector has write: true. Add " + needWrite.map((x) => "write: true to the { server: \"" + x.server + "\" } entry (capabilities.mcp.servers[].write = true)").join(" and ") + " and publish again, or call only read-only tools. Viewers are not asked about this: without write: true every such call fails. Nothing was published." };
  if (!missing.length) return { warnings: [] };
  if (checked === declared && missing.length === declared) return { error: "error: none of the connector tools this page declares exist (" + missing.slice(0, 10).join(", ") + "): check the names against the connector's tool list. Nothing was published." };
  return { warnings: ["Some connector tools this page declares don't exist, and calls to them will fail: " + missing.slice(0, 10).join(", ") + (missing.length > 10 ? ", …" : "") + "."] };
}
