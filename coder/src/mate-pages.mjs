/**
 * MATES' PAGES ARE CODER'S PAGES (2026-12-28). A Mate makes, changes, shares and deletes a page with the same feature as Coder: the same
 * store (coder/<uid>/artifacts/), versions, comments, saved data, files, limits and rules (coder-artifacts.mjs and the files beside it).
 * What says whose a page is: its row's `mate`, the Mate (its chat) that made it. Coder's lists leave those out and a Mate's lists hold only
 * those (`ofSide`); every Mate of an account shares them, as before.
 *
 * What only a Mate's page has is kept on top of the shared page: `live` (mate-live.mjs), numbers read again from a connected app and buttons
 * that ask each time.
 *
 * PAGES FROM BEFORE (coder/<uid>/gloopy/pages.json, pages/<id>.html) come over when they are read: `matePagesReady` copies each one, with its
 * version number, link and public state, and marks the old row `moved`. The old file and row stay as they were, so it can be undone: take the
 * rows with `mate` out of the new list and the marks off the old one. The link index (coder/page-links/) still names them ns "gloopy", which
 * findLink reads as the shared page of the same id. An old page keeps the looser picture rules it was made under (`oldLook`) until it is
 * published again.
 */
import { updateJson, getJson } from "./coder-store.mjs";
import { pageListKey, pageFileKey, PAGE_ID, ARTIFACT_CSP } from "./gloopy-pages.mjs";
import { GLOOPY_CHAT_ID, GLOOPY_ID } from "../container/gloopy-chats.mjs";
import { rawList, changeList, artifactNow, LINK_ID } from "./coder-artifacts.mjs";
import { nextManifest, saveVersion } from "./coder-artifact-files.mjs";
import { keepLive } from "./mate-live.mjs";

/** Whose page a row is: "mates" or "coder"; and whose a chat's record is. */
export const sideOf = (p) => (p && p.mate ? "mates" : "coder");
export const sideOfMeta = (meta) => (meta && (meta.kind === "gloopy" || meta.mate === true) ? "mates" : "coder");
export const ofSide = (list, side) => list.filter((p) => sideOf(p) === side);
/** The Mate that made a page, by its chat's id ("" for a page of Coder's). */
export const makerOf = (chat) => (GLOOPY_CHAT_ID.test(String(chat || "")) ? String(chat) : GLOOPY_ID);
/** The Mate's name, for the words on a page: "Mate" when it was never given one. */
export async function makerName(bucket, uid, p) {
  if (!p || !p.mate) return "";
  const m = await getJson(bucket, ["coder", uid, p.mate, "meta.json"].join("/"), null), n = String((m && m.name) || "").replace(/\s+/g, " ").trim().slice(0, 40);
  return n && !(p.mate === GLOOPY_ID && n === "Gloopy") ? n : "Mate";
}
/** The Mate a page's comments go to: the last one that published it, or, once that one was deleted, the first. -> { chat, name } */
export async function answererOf(bucket, uid, p) {
  const at = String(p.coderChat || p.chat || p.mate), own = GLOOPY_CHAT_ID.test(at) ? at : p.mate;
  if (at.includes(":")) return { chat: at, name: "Mate" };
  const chat = (await getJson(bucket, ["coder", uid, own, "meta.json"].join("/"), null)) ? own : GLOOPY_ID;
  return { chat, name: await makerName(bucket, uid, { mate: chat }) };
}

const oldRows = (l) => (Array.isArray(l) ? l : []).filter((p) => p && PAGE_ID.test(String(p.id)) && typeof p.title === "string");
/** The pages from before, brought over. Costs one small read when there is nothing to do. */
export async function matePagesReady(bucket, uid) {
  const left = oldRows(await getJson(bucket, pageListKey(uid, "gloopy"), [])).filter((p) => p.moved !== true);
  if (!left.length) return 0;
  const done = [], have = new Map((await rawList(bucket, uid)).map((p) => [p.id, p]));
  for (const p of left) {
    if (have.has(p.id)) { if (have.get(p.id).mate) done.push(p.id); continue; }
    const o = await bucket.get(pageFileKey(uid, p.id, "gloopy"));
    if (!o) continue;
    const html = await o.text(), version = Number(p.version) || 1, at = Number(p.at) || Number(p.updated) || 0, updated = Number(p.updated) || at, size = new TextEncoder().encode(html).length;
    const made = await nextManifest(bucket, uid, null, p.id, html, undefined, async () => null);
    if (made.error) continue;
    await bucket.put(pageFileKey(uid, p.id, "artifacts"), html, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
    await saveVersion(bucket, uid, p.id, version, made, { at: new Date(updated).toISOString() }); // (false: another request brought the same version over.)
    const mate = makerOf(p.chat);
    const row = { id: p.id, title: p.title, version, at, updated, size, mate, chat: mate, coderChat: mate, oldLook: true, oldUpTo: version, ...(p.public === true ? { public: true } : {}), ...(p.linkN ? { linkN: p.linkN } : {}), ...(LINK_ID.test(String(p.link || "")) ? { link: p.link } : {}), ...(Array.isArray(p.pastLinks) ? { pastLinks: p.pastLinks } : {}), versions: [{ version, at: new Date(updated).toISOString(), size }] };
    // (Its old row must still be there: one deleted meanwhile is not brought back.)
    if (!oldRows(await getJson(bucket, pageListKey(uid, "gloopy"), [])).some((x) => x.id === p.id)) continue;
    await changeList(bucket, uid, (list) => (list.some((x) => x.id === p.id) ? undefined : [...list, row]));
    done.push(p.id);
  }
  if (done.length) await updateJson(bucket, pageListKey(uid, "gloopy"), (l) => { const list = Array.isArray(l) ? l : []; for (const x of list) if (x && done.includes(x.id)) x.moved = true; return list; }, { fallback: [], tries: 12 });
  return done.length;
}
/** The pages of an account's Mates, newest first, as their rows are kept. */
export async function matePages(bucket, uid) {
  await matePagesReady(bucket, uid);
  return ofSide(await rawList(bucket, uid), "mates").sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0));
}
/** One as a list shows it. */
export const pageEntry = (p) => ({ id: p.id, title: p.title, version: Number(p.version) || 1, at: Number(p.at) || 0, updated: Number(p.updated) || 0, size: Number(p.size) || 0, mate: p.mate, ...(p.public === true ? { public: true } : {}) });
/** A deleted page's copy from before, gone too. */
export async function dropOldPage(bucket, uid, id) {
  let had = false;
  await updateJson(bucket, pageListKey(uid, "gloopy"), (l) => { const list = Array.isArray(l) ? l : []; had = list.some((x) => x && x.id === id); return had ? list.filter((x) => !x || x.id !== id) : undefined; }, { fallback: [], tries: 12 });
  if (had && typeof bucket.delete === "function") await bucket.delete(pageFileKey(uid, id, "gloopy"));
}

/** The rules an old page is shown under: Coder's, with the pictures and the code addresses it was allowed when it was made. */
const OLD_CODE = " https://cdn.jsdelivr.net";
const oldRules = () => ARTIFACT_CSP.replace("script-src 'unsafe-inline'", "script-src 'unsafe-inline'" + OLD_CODE)
  .replace("style-src 'unsafe-inline'", "style-src 'unsafe-inline'" + OLD_CODE + " https://cdnjs.cloudflare.com https://unpkg.com")
  .replace("img-src data: blob:", "img-src https: data: blob:").replace("media-src data: blob:", "media-src https: data: blob:").replace(/connect-src [^;]*/, "connect-src 'none'");
export const oldLookCsp = (p) => (p && p.mate && p.oldLook === true && !(p.capabilities && Object.keys(p.capabilities).length) ? oldRules() : "");

/** The pages of a turn that ended on a computer whose program is from before this: published now, each under the id its card already has. */
export async function keepTurnPages(env, bucket, uid, meta, requests, chat, now = Date.now()) {
  const list = (Array.isArray(requests) ? requests : []).filter((r) => r && PAGE_ID.test(String(r.id)) && typeof r.html === "string" && r.html && r.title).slice(0, 5);
  if (!list.length) return 0;
  let kept = 0;
  const have = new Set((await matePages(bucket, uid)).map((p) => p.id));
  for (const r of list) {
    const a = await artifactNow(env, bucket, uid, meta, { op: "publish", html: r.html, title: r.title, ...(have.has(r.id) ? { id: r.id, force: true } : {}), ...(r.note ? { label: r.note } : {}) }, { now, chat, newId: have.has(r.id) ? "" : r.id });
    if (a && a.ok) { kept++; have.add(r.id); }
  }
  await keepLive(bucket, uid, list);
  return kept;
}
