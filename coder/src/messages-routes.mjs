// MESSAGES' ADDRESSES (2026-12-25): /api/coder/messages and what is under it. All of it answers as the signed-in PERSON and names the
// team; every call first goes through memberNow (src/team-place.mjs), then to that team's room (src/messages-room.mjs), which decides
// what this person may see. Switched off (CODER_MESSAGES, src/messages-config.mjs): "not found", but for the first line.
//
//   GET  /messages                       { on }
//   GET  /messages/<team>/start          the people, this person's chats, their settings and `rev`, the last change
//   GET  /messages/<team>/changes?since= the same as now, with every message changed since (a page whose line is down asks this)
//   POST /messages/<team>/ticket         { ticket } good for one line, for a minute
//   GET  /messages/<team>/live           the line: a WebSocket, asked for with the ticket (never with the sign-in)
//   GET  /messages/<team>/chat?id=&before=|around=|after=    a chat's messages       POST …/find   { q, before } words in them
//   POST /messages/<team>/<what>         send edit delete react read · dm group set add out own · halt · unshare share
//   POST /messages/<team>/files?chat=    one file: its name, then its bytes (sealFile), then its id goes with a message
//   GET  /messages/<team>/files/<id>     the file, or a stretch of it (Range)
//   POST /messages/<team>/pic?chat=&ver= a group's picture      GET …/pic/<chat>
//   GET  /messages/<team>/shared/<id>    a chat somebody shared, to read        GET …/chats   the person's own, to share one
//   GET  /messages/<team>/mates          the person's own Mates, for @ in the message box
//   GET  /messages/<team>/export?after=  their own copy of their chats
//
// Nothing somebody wrote is ever in an address or a header (a search, a file's name): those stand in the server's logs. Files, pictures
// and shared copies are sealed before they go into the bucket, and what kind they are is not said there either (messages-seal.mjs).
import { bodyUpTo } from "./host-cloud.mjs";
import { memberNow, PlaceStop, stopAnswer, TEAM_ID } from "./team-place.mjs";
import { MFA_NEEDED } from "./coder-routes.mjs";
import { sniffImage } from "./coder-profile.mjs";
import { getJson } from "./coder-store.mjs";
import { readable, wordsOf } from "./team-chats.mjs";
import { asPerson, matesOf } from "./messages-ai.mjs";
import { offHere, TEAM_OFF } from "./team-shared.mjs";
import { M, messagesOn, room, fileKey, picKey, shareKey } from "./messages-config.mjs";
import { sealer, sealFile, sealedRange, openStream, SealStop, AT } from "./messages-seal.mjs";

export const MESSAGES_PATH = "/api/coder/messages";
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const WHY = {
  gone: ["That is not there, or not for you.", 404], op: ["not found", 404], out: ["You are not in this team any more.", 403], role: ["You can’t change that.", 403], unpaid: ["This team is read only until its admin pays.", 409],
  slow: ["That was a lot at once. Wait a moment, then try again.", 429], asks: ["That is a lot of asks at once. Wait a few minutes, then ask again.", 429], big: ["That message is too long. Send it as a file, or in parts.", 413], empty: ["Write something first.", 400], bad: ["That can’t be sent.", 400],
  files: ["At most " + M.filesPer + " files with one message.", 400], file: ["One of those files is gone. Attach it again.", 409], nofile: ["That file is empty.", 400], bigfile: ["That file is over " + M.fileMax / 1048576 + " MB.", 413], full: ["Your team’s Messages are full. Delete some files first.", 409],
  left: ["They are not in this team any more.", 409], reply: ["The message you reply to is gone.", 409], ver: ["Somebody changed this just now. Here is how it is.", 409], name: ["Give the group a name.", 400], alone: ["Add somebody to the group.", 400], groups: ["This team has as many groups as it can have.", 409], many: ["That message has as many reactions as it can hold.", 409],
  locked: ["Messages can’t be opened right now. Nothing is lost. Try again in a while.", 503], broken: ["That can’t be read. What was kept of it is damaged.", 409],
  mates: ["Your Mates can’t be reached right now. Try again in a moment.", 503],
  hour: ["That is not an hour. Write it like 20:00.", 400], nothing: ["There is nothing in that chat yet.", 409],
  pic: ["Use a JPEG, PNG or WebP picture of at most 200 KB.", 400], local: ["That chat could not be read on this computer.", 400],
};
export const refuse = (r) => { const w = WHY[r.why] || WHY.gone, { ok, ...more } = r; return json({ ...more, error: w[0] }, w[1]); };
const send = (r) => (r.ok ? json(r) : refuse(r));
const POSTS = new Set(["send", "edit", "delete", "react", "read", "dm", "group", "set", "add", "out", "own", "halt", "unshare", "ticket", "find"]);
/** What puts something of theirs there. */
const NEW = new Set(["send", "edit", "react", "dm", "group", "set", "add", "files", "pic", "share"]);
/** (What kind of thing it is stays inside it, sealed.) */
const NO_KIND = Object.freeze({ httpMetadata: { contentType: "application/octet-stream" } });
const CHAT = /^[a-z0-9][a-z0-9-]{2,40}$/, isGif = (u) => u.length > 6 && /^GIF8[79]a$/.test(String.fromCharCode(...u.slice(0, 6)));
/** (Whatever it is, it is only ever a file to save, or a picture by its own first bytes: nothing runs from here.) */
const bytesOut = (body, type, name, more = {}, status = 200) => new Response(body, { status, headers: { ...more, "content-type": type || "application/octet-stream", "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "content-disposition": (type ? "inline" : "attachment") + (name ? "; filename*=UTF-8''" + encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16)) : "") } });
/** A picture's bytes, no more than `max`: null when there are more. */
async function bytesOf(request, max) {
  return bodyUpTo(request, max);
}
/** The one stretch a Range asks for: { from, to }; null: all of it; "no": none of it is there. */
function stretch(request, size) {
  const m = !request.headers.has("if-range") && /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || ""); if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return m[1] && m[2] && Number(m[2]) < from ? null : from >= size || (!m[1] && !Number(m[2])) ? "no" : { from, to };
}

/** A file, or the stretch of it that was asked for, opened as it goes out. */
export async function fileOut({ request, env, id }, fid, f) {
  if (!f.ok) return refuse(f);
  const key = fileKey(id, fid), bucket = env.CODER_BUCKET;
  if (f.plain) { const o = await bucket.get(key); return o ? bytesOut(o.body, f.type, f.name) : refuse({ why: "gone" }); }
  const r = stretch(request, f.size), all = { "accept-ranges": "bytes" }; if (r === "no") return new Response(null, { status: 416, headers: { "content-range": "bytes */" + f.size } });
  const { from, to } = r || { from: 0, to: f.size - 1 }, S = await sealer(env, id), o = await bucket.get(key, r ? { range: sealedRange(f.size, from, to) } : undefined); if (!o) return refuse({ why: "gone" });
  const body = await openStream(S, o.body, { size: f.size, from, to, at: AT.file({ id: fid, chat: f.chat, uid: f.uid }, "bytes") });
  return bytesOut(body, f.type, f.name, { ...all, "content-length": String(to - from + 1), ...(r ? { "content-range": "bytes " + from + "-" + to + "/" + f.size } : {}) }, r ? 206 : 200);
}

export async function handleMessages(request, env, ctx, how) {
  // (No key to seal with: said, and nothing is kept in the clear.)
  try { return await answer(request, env, ctx, how); } catch (e) { if (e instanceof SealStop) return refuse({ why: e.why }); throw e; }
}
async function answer(request, env, ctx, { authUser, coderAllowed, coder }) {
  const url = new URL(request.url), parts = url.pathname.slice(MESSAGES_PATH.length).split("/").filter(Boolean), m = request.method, q = url.searchParams, bucket = env.CODER_BUCKET;
  if (env.CODER_ON !== "on") return json({ error: "not found" }, 404);
  const on = messagesOn(env), id = parts[0] || "", what = parts[1] || "", third = parts[2] || "";
  if (!on && parts.length) return json({ error: "not found" }, 404);
  // (The line is opened with its ticket alone: a browser can send no header with a WebSocket, and a sign-in has no place in one.)
  if (what === "live" && parts.length === 2 && m === "GET") return request.headers.get("upgrade") === "websocket" && TEAM_ID.test(id) ? env.TEAM_ROOM.get(env.TEAM_ROOM.idFromName(id)).fetch(request) : json({ error: "not found" }, 404);
  const user = await authUser(request);
  if (user && typeof user.id !== "string") return user.down === true ? json({ error: "Sign-in could not be checked. Try again in a minute." }, 503) : json({ error: MFA_NEEDED, mfa: true }, 401);
  if (!user) return json({ error: "Sign in again.", signin: true }, 401);
  if (!coderAllowed(env, user)) return json({ error: "Coder is not open to this account yet." }, 403);
  if (!parts.length) return m === "GET" ? json({ ok: true, on }) : json({ error: "method" }, 405);
  if (!TEAM_ID.test(id) || parts.length > 3) return json({ error: "not found" }, 404);
  let me;
  try { me = await memberNow(env, id, { uid: user.id }, { user, request }); } catch (e) { if (e instanceof PlaceStop) return stopAnswer(e); throw e; }
  // (The Owner's switch, Settings > What the team can use: off for everybody, on every way in.)
  if ((await offHere(bucket, me.place)).messages === true) return json({ error: TEAM_OFF, teamOff: "messages" }, 403);
  const who = { uid: me.uid, works: me.works }, ask = (op, args) => room(env, id, op, args, who), as = { id: me.place, email: user.how && user.how.sso ? me.email : user.email, person: me.uid, place: me };

  if (m === "GET") {
    if (parts.length === 2) switch (what) {
      case "start": return send(await ask("start"));
      case "changes": return send(await ask("changes", { since: Number(q.get("since")) }));
      case "chat": return send(await ask("chat", { chat: q.get("id") || "", before: Number(q.get("before")) || 0, after: Number(q.get("after")) || 0, around: q.get("around") || "" }));
      case "export": return send(await ask("export", { after: Number(q.get("after")) || 0 }));
      case "mates": { const r = await matesOf(coder, as); return json({ ok: true, mates: r.mates }); }
      case "chats": return json({ ok: true, chats: await ownChats() });
    }
    if (third && what === "files") return fileOut({ request, env, id }, third, await ask("file", { id: third }));
    if (third && what === "pic") { const f = await ask("pic", { chat: third }), b = f.ok ? await kept(picKey(id, third), AT.pic(third), f.plain) : null; return b ? bytesOut(b, sniffImage(b) || "image/jpeg", "") : refuse(f.ok ? { why: "gone" } : f); }
    if (third && what === "shared") { const f = await ask("shared", { id: third }), b = f.ok ? await kept(shareKey(id, third), AT.share(f.chat, third), f.plain) : null, d = b && JSON.parse(new TextDecoder().decode(b)); return d ? json({ ok: true, title: d.title, kind: d.kind, at: d.at, by: f.by, events: d.events, ...(d.cut ? { cut: true } : {}) }) : refuse(f.ok ? { why: "gone" } : f); }
    return json({ error: "not found" }, 404);
  }
  if (m !== "POST" || parts.length !== 2) return json({ error: "method" }, 405);
  // (Their admin can read what is written here from now on: nothing new before they have said that they know.)
  if (!me.agreed && NEW.has(what)) return stopAnswer(new PlaceStop("agree", me));
  if (what === "files") {
    // (The place first: somebody who may not write here sends no bytes into it.)
    const can = await ask("mayread", { chat: q.get("chat") || "" }); if (!can.ok) return refuse(can);
    const x = await sealFile(await seal(), request.body, { max: M.fileMax, sent: Number(request.headers.get("content-length")) || 0, at: AT.file({ id: can.id, chat: q.get("chat"), uid: me.uid }, "bytes") }); if (x.why) return refuse(x);
    const type = sniffImage(x.head) || (isGif(x.head) ? "image/gif" : ""), r = await ask("filenew", { id: can.id, chat: q.get("chat"), name: x.name, size: x.size, type, w: q.get("w"), h: q.get("h") });
    if (!r.ok) { if (x.bytes.cancel) await x.bytes.cancel().catch(() => {}); return refuse(r); }
    // (An upload that is cut off in the middle: its place is given back, though whoever sent it is gone.)
    const put = bucket.put(fileKey(id, r.file.id), x.bytes, NO_KIND).then(() => null, async (e) => { await ask("fileout", { id: r.file.id }).catch(() => {}); return e || new Error("not kept"); });
    if (ctx && ctx.waitUntil) ctx.waitUntil(put);
    const bad = await put; if (bad) throw bad;
    return json(r);
  }
  if (what === "pic") {
    const chat = q.get("chat") || "", b = await bytesOf(request, M.picMax), type = b && sniffImage(b); if (!type) return refuse({ why: "pic" });
    const can = await ask("mayset", { chat, ver: Number(q.get("ver")) }); if (!can.ok) return refuse(can);
    await bucket.put(picKey(id, chat), await (await seal()).bytes(b, AT.pic(chat)), NO_KIND);
    return send(await ask("set", { chat, placed: true, pic: true }));
  }
  let b = null; try { b = await request.json(); } catch { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return refuse({ why: "bad" });
  if (what === "share") return await share(b);
  if (!POSTS.has(what)) return json({ error: "not found" }, 404);
  // (Which Mates are theirs is looked up here: never taken from what was sent.)
  const { share: _never, own: _nor, placed: _put, ...args } = b;
  if (what === "set" && args.pic) return refuse({ why: "bad" }); // (a picture comes with its bytes, above)
  if (what === "send" && String(args.text || "").includes("@")) {
    const l = await matesOf(coder, as);
    // (They picked a Mate, and which are theirs can't be read right now: nothing is sent, and the page sends it again by itself.)
    if ((!l.status || l.status >= 500) && Array.isArray(args.mates) && args.mates.length) return refuse({ why: "mates" });
    args.own = l.mates;
  }
  return send(await ask(what, args));

  function seal() { return sealer(env, id); }
  /** Something small from the bucket, opened; null when it is not there. (`plain`: it may be from before things were sealed.) */
  async function kept(key, at, plain) {
    const o = await bucket.get(key); if (!o) return null;
    const b = new Uint8Array(await o.arrayBuffer());
    return plain && b[0] !== 1 ? b : (await seal()).open(b, at);
  }
  /** The person's own Coder and Mate chats in this team, the last used first. */
  async function ownChats() {
    const [c, g] = await Promise.all([asPerson(coder, as, "/projects"), asPerson(coder, as, "/gloopy/chats")]);
    return [...(Array.isArray(c.projects) ? c.projects : []).filter((x) => !x.archived).map((x) => ({ id: x.id, kind: "coder", title: x.title || x.name || x.repo || "Chat", at: x.at || 0, ...(x.where === "local" ? { local: true } : {}) })), ...(Array.isArray(g.chats) ? g.chats : []).map((x) => ({ id: x.id, kind: "mate", title: x.name || "Mate", at: x.at || 0 }))].sort((x, y) => y.at - x.at).slice(0, 100);
  }
  /**
   * A CODER OR MATE CHAT SHARED INTO A MESSAGE: a copy as it is now, to read only, for the people in that chat until it is taken back. The
   * same words pass as for whoever may read a team's chats (readable): never a step's output, a login or a card. One on the person's
   * own computer comes from their page (`events`); what they send is checked in the same way.
   */
  async function share(b) {
    const cid = String(b.what || ""); if (!CHAT.test(cid)) return refuse({ why: "gone" });
    const meta = await getJson(bucket, "coder/" + me.place + "/" + cid + "/meta.json", null); if (!meta) return refuse({ why: "gone" });
    const s = await ask("sharing", { chat: b.chat }); if (!s.ok) return refuse(s);
    const mate = /^gloopy/.test(cid), local = meta.where === "local"; let events;
    if (local) { if (!Array.isArray(b.events) || !b.events.length) return refuse({ why: "local" }); events = readable(b.events); }
    else events = await wordsOf(bucket, me.place, cid);
    // (A new Mate's greeting alone is nothing said.)
    if (!events.length || (mate && events.length === 1 && events[0].type === "text")) return refuse({ why: "nothing" });
    const title = String((mate ? meta.name : meta.title) || (local && b.title) || meta.name || "Chat").replace(/\s+/g, " ").slice(0, 120), d = { title, kind: mate ? "mate" : "coder", at: Date.now(), events };
    while (d.events.length > 1 && JSON.stringify(d).length > M.shareMax) { d.events = d.events.slice(Math.ceil(d.events.length / 4)); d.cut = true; }
    await bucket.put(shareKey(id, s.id), await (await seal()).bytes(new TextEncoder().encode(JSON.stringify(d)), AT.share(b.chat, s.id)), NO_KIND);
    const drop = () => bucket.delete(shareKey(id, s.id)).catch(() => {});
    let r; try { r = await ask("send", { chat: b.chat, text: b.text || "", reply: b.reply || "", nonce: b.nonce, share: { id: s.id, kind: d.kind, title } }); } catch (e) { await drop(); throw e; }
    if (!r.ok || r.again) await drop();
    return send(r);
  }
}
