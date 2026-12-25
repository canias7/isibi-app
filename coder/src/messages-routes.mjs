// MESSAGES' ADDRESSES (2026-12-25): /api/coder/messages and what is under it. All of it answers as the signed-in PERSON and names the
// team; every call first goes through memberNow (src/team-place.mjs), then to that team's room (src/messages-room.mjs), which decides
// what this person may see. Switched off (CODER_MESSAGES, src/messages-config.mjs): "not found", but for the first line.
//
//   GET  /messages                       { on }
//   GET  /messages/<team>/start          the people, this person's chats, their settings and `rev`, the last change
//   GET  /messages/<team>/changes?since= the same as now, with every message changed since (a page whose line is down asks this)
//   POST /messages/<team>/ticket         { ticket } good for one line, for a minute
//   GET  /messages/<team>/live           the line: a WebSocket, asked for with the ticket (never with the sign-in)
//   GET  /messages/<team>/chat?id=&before=|around=      a chat's messages       GET …/find?q=&before=   words in them
//   POST /messages/<team>/<what>         send edit delete react read · dm group set add out own · halt · unshare share
//   POST /messages/<team>/files?chat=    one file's bytes (x-file-name), then its id goes with a message   GET …/files/<id>
//   POST /messages/<team>/pic?chat=&ver= a group's picture      GET …/pic/<chat>
//   GET  /messages/<team>/shared/<id>    a chat somebody shared, to read        GET …/chats   the person's own, to share one
//   GET  /messages/<team>/mates          the person's own Mates, for @ in the message box
//   GET  /messages/<team>/export?after=  their own copy of their chats
import { memberNow, PlaceStop, stopAnswer, TEAM_ID } from "./team-place.mjs";
import { MFA_NEEDED } from "./coder-routes.mjs";
import { sniffImage } from "./coder-profile.mjs";
import { getJson, putJson } from "./coder-store.mjs";
import { readable } from "./team-chats.mjs";
import { closePrivate, withoutLines, asPerson, matesOf } from "./messages-ai.mjs";
import { offHere, TEAM_OFF } from "./team-shared.mjs";
import { M, messagesOn, room, fileKey, picKey, shareKey } from "./messages-config.mjs";

export const MESSAGES_PATH = "/api/coder/messages";
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const WHY = {
  gone: ["That is not there, or not for you.", 404], op: ["not found", 404], out: ["You are not in this team any more.", 403], role: ["You can’t change that.", 403], unpaid: ["This team is read only until its owner pays.", 409],
  slow: ["That was a lot at once. Wait a moment, then try again.", 429], asks: ["That is a lot of asks at once. Wait a few minutes, then ask again.", 429], big: ["That message is too long. Send it as a file, or in parts.", 413], empty: ["Write something first.", 400], bad: ["That can’t be sent.", 400],
  files: ["At most " + M.filesPer + " files with one message.", 400], file: ["One of those files is gone. Attach it again.", 409], nofile: ["That file is empty.", 400], bigfile: ["That file is over " + M.fileMax / 1048576 + " MB.", 413], full: ["Your team’s Messages are full. Delete some files first.", 409],
  left: ["They are not in this team any more.", 409], reply: ["The message you reply to is gone.", 409], ver: ["Somebody changed this just now. Here is how it is.", 409], name: ["Give the group a name.", 400], alone: ["Add somebody to the group.", 400], groups: ["This team has as many groups as it can have.", 409], many: ["That message has as many reactions as it can hold.", 409],
  pic: ["Use a JPEG, PNG or WebP picture of at most 200 KB.", 400], local: ["That chat could not be read on this computer.", 400],
};
const refuse = (r) => { const w = WHY[r.why] || WHY.gone, { ok, ...more } = r; return json({ ...more, error: w[0] }, w[1]); };
const send = (r) => (r.ok ? json(r) : refuse(r));
const POSTS = new Set(["send", "edit", "delete", "react", "read", "dm", "group", "set", "add", "out", "own", "halt", "unshare", "ticket"]);
const CHAT = /^[a-z0-9][a-z0-9-]{2,40}$/, isGif = (u) => u.length > 6 && /^GIF8[79]a$/.test(String.fromCharCode(...u.slice(0, 6)));
/** (Whatever it is, it is only ever a file to save, or a picture by its own first bytes: nothing runs from here.) */
const bytesOut = (body, type, name) => new Response(body, { status: 200, headers: { "content-type": type || "application/octet-stream", "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "content-disposition": (type ? "inline" : "attachment") + (name ? "; filename*=UTF-8''" + encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16)) : "") } });
/** The bytes sent, no more than `max`: null when there are more. */
async function bytesOf(request, max) {
  if (Number(request.headers.get("content-length")) > max) return null;
  const b = new Uint8Array(await request.arrayBuffer());
  return b.length > max ? null : b;
}
const nameOf = (request) => { const v = request.headers.get("x-file-name") || ""; try { return decodeURIComponent(v); } catch { return v; } };

export async function handleMessages(request, env, ctx, { authUser, coderAllowed, coder }) {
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
      case "chat": return send(await ask("chat", { chat: q.get("id") || "", before: Number(q.get("before")) || 0, around: q.get("around") || "" }));
      case "find": return send(await ask("find", { q: q.get("q") || "", before: Number(q.get("before")) || 0 }));
      case "export": return send(await ask("export", { after: Number(q.get("after")) || 0 }));
      case "mates": { const r = await matesOf(coder, as); return json({ ok: true, mates: r.mates }); }
      case "chats": return json({ ok: true, chats: await ownChats() });
    }
    if (third && what === "files") { const f = await ask("file", { id: third }), o = f.ok && (await bucket.get(fileKey(id, third))); return o ? bytesOut(o.body, f.type, f.name) : refuse({ why: "gone" }); }
    if (third && what === "pic") { const f = await ask("pic", { chat: third }), o = f.ok && (await bucket.get(picKey(id, third))); return o ? bytesOut(o.body, (o.httpMetadata && o.httpMetadata.contentType) || "image/jpeg", "") : refuse({ why: "gone" }); }
    if (third && what === "shared") { const f = await ask("shared", { id: third }), d = f.ok && (await getJson(bucket, shareKey(id, third), null)); return d ? json({ ok: true, title: d.title, kind: d.kind, at: d.at, by: f.by, events: d.events }) : refuse({ why: "gone" }); }
    return json({ error: "not found" }, 404);
  }
  if (m !== "POST" || parts.length !== 2) return json({ error: "method" }, 405);
  if (what === "files") {
    // (The place first: somebody who may not write here sends no bytes into it.)
    const can = await ask("mayread", { chat: q.get("chat") || "" }); if (!can.ok) return refuse(can);
    const b = await bytesOf(request, M.fileMax); if (!b) return refuse({ why: "bigfile" });
    const type = sniffImage(b) || (isGif(b) ? "image/gif" : ""), r = await ask("filenew", { chat: q.get("chat"), name: nameOf(request), size: b.length, type, w: q.get("w"), h: q.get("h") });
    if (!r.ok) return refuse(r);
    try { await bucket.put(fileKey(id, r.file.id), b, { httpMetadata: { contentType: type || "application/octet-stream" } }); } catch (e) { await ask("fileout", { id: r.file.id }).catch(() => {}); throw e; }
    return json(r);
  }
  if (what === "pic") {
    const chat = q.get("chat") || "", can = await ask("mayset", { chat }); if (!can.ok) return refuse(can);
    const b = await bytesOf(request, M.picMax), type = b && sniffImage(b); if (!type) return refuse({ why: "pic" });
    await bucket.put(picKey(id, chat), b, { httpMetadata: { contentType: type } });
    return send(await ask("set", { chat, ver: Number(q.get("ver")), pic: true }));
  }
  let b = null; try { b = await request.json(); } catch { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return refuse({ why: "bad" });
  if (what === "share") return await share(b);
  if (!POSTS.has(what)) return json({ error: "not found" }, 404);
  // (Which Mates are theirs is looked up here: never taken from what was sent.)
  const { share: _never, own: _nor, ...args } = b;
  if (what === "send" && String(args.text || "").includes("@")) args.own = (await matesOf(coder, as)).mates;
  return send(await ask(what, args));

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
    else { const c = await closePrivate(bucket, me.place, cid, await getJson(bucket, "coder/" + me.place + "/" + cid + "/events.json", [])); events = withoutLines(readable(c.events), c.lines); }
    const title = String((mate ? meta.name : meta.title) || (local && b.title) || meta.name || "Chat").replace(/\s+/g, " ").slice(0, 120), d = { title, kind: mate ? "mate" : "coder", at: Date.now(), events };
    while (d.events.length > 1 && JSON.stringify(d).length > M.shareMax) d.events = d.events.slice(Math.ceil(d.events.length / 4));
    await putJson(bucket, shareKey(id, s.id), d);
    const drop = () => bucket.delete(shareKey(id, s.id)).catch(() => {});
    let r; try { r = await ask("send", { chat: b.chat, text: b.text || "", reply: b.reply || "", nonce: b.nonce, share: { id: s.id, kind: d.kind, title } }); } catch (e) { await drop(); throw e; }
    if (!r.ok || r.again) await drop();
    return send(r);
  }
}
