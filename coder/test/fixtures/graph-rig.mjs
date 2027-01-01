// A MADE-UP MICROSOFT (2026-12-31): its sign-in page's server and Graph, as its documentation says they answer, with made-up people. No network. Used by the
// ms365-*.test.mjs files and own-connectors.test.mjs. What Graph refuses is refused here too ($search beside $filter, an upload piece of the wrong size, a changed
// file's If-Match, a change without a length …), so a tool that would fail there fails here.
import { ownServer } from "../../src/own-servers.mjs";
import { MICROSOFT_URL } from "../../src/own-connectors.mjs";

export const KEYS = { MICROSOFT_CLIENT_ID: "00000000-aaaa-4bbb-8ccc-000000000001", MICROSOFT_CLIENT_SECRET: "made-up-secret" };
const J = (v, s = 200, h = {}) => new Response(v === undefined || s === 204 ? null : JSON.stringify(v), { status: s, headers: { "content-type": "application/json", ...h } });
export const no = (status, code, message = code) => J({ error: { code, message } }, status);
const TENANT = { work: "11111111-2222-4333-8444-555555555555", personal: "9188040d-6c67-4c5b-b112-36a304b66dad" };
export const addr = (address, name = "") => ({ emailAddress: { address, name: name || address } });

/** A person with an account there. `kind`: "work" or "personal". */
export function account(mail, { name = mail.split("@")[0], kind = "work", ...more } = {}) {
  return {
    id: "user-" + mail, mail: kind === "work" ? mail : null, upn: mail, name, kind, n: 0,
    folders: [{ id: "inbox", displayName: "Inbox" }, { id: "drafts", displayName: "Drafts" }, { id: "sentitems", displayName: "Sent Items" }, { id: "deleteditems", displayName: "Deleted Items" }, { id: "archive", displayName: "Archive" }],
    mails: [], sent: [], calendars: [{ id: "cal-main", name: "Calendar", isDefaultCalendar: true, canEdit: true }], events: [], told: [], contacts: [], files: new Map([["", { id: "root", folder: true }]]), lists: [{ id: "list-1", displayName: "Tasks", wellknownListName: "defaultList" }], tasks: [], books: [], pages: [], busy: {}, ...more,
  };
}
/** Microsoft with these people. `w.who`: who signs in. `w.hook(url, init)`: its own answer to anything. `w.log`: what was asked. */
export function microsoft(...people) {
  const w = { people, who: people[0], tokens: new Map(), fresh: new Map(), n: 0, log: [], hook: null, tokenError: null, asked: [], ups: new Map(), downs: new Map(), keys: KEYS };
  w.give = (p) => { const n = ++w.n, t = (p.kind === "work" ? "eyJ0.work." : "EwBopaque") + n; w.tokens.set(t, p); const r = "M.R3_" + n; w.fresh.set(r, p); return { access: t, refresh: r }; };
  w.end = () => { w.tokens.clear(); };
  w.fetchFn = async (at, init = {}) => {
    const u = new URL(String(at)), m = init.method || "GET"; w.log.push(m + " " + decodeURIComponent(u.href));
    if (w.hook) { const r = await w.hook(u, init); if (r) return r; }
    if (u.hostname === "login.microsoftonline.com") return w.login(u, init);
    if (u.hostname === "graph.microsoft.com") return graphAt(w, u, m, init);
    if (u.hostname === "up.contoso-files.test") return upAt(w, u, m, init); if (u.hostname === "down.contoso-files.test") { if (new Headers(init.headers).get("authorization")) return no(401, "unauthenticated"); const f = w.downs.get(u.pathname); return f ? new Response(f.bytes, { headers: { "content-length": String(f.bytes.length) } }) : no(404, "itemNotFound"); }
    throw new TypeError("nobody at " + u.href);
  };
  w.login = (u, init) => {
    if (u.pathname !== "/common/oauth2/v2.0/token" || init.method !== "POST") return J({}, 404);
    const f = Object.fromEntries(new URLSearchParams(init.body)); w.asked.push(f); if (w.tokenError) return J(w.tokenError, w.tokenError.status || 400);
    const bad = (error, n) => J({ error, error_description: "AADSTS" + n + ": made up" }, 400);
    if (f.resource !== undefined) return bad("invalid_target", 901002); if (f.client_id !== w.keys.MICROSOFT_CLIENT_ID) return bad("unauthorized_client", 700016); if (f.client_secret !== w.keys.MICROSOFT_CLIENT_SECRET) return J({ error: "invalid_client", error_description: "AADSTS7000215: Invalid client secret provided." }, 401);
    let p; if (f.grant_type === "authorization_code") { if (!f.code_verifier || !f.redirect_uri) return bad("invalid_grant", 501481); p = w.who; } else { p = w.fresh.get(f.refresh_token); if (!p) return bad("invalid_grant", 70008); w.fresh.delete(f.refresh_token); for (const [t, x] of w.tokens) if (x === p) w.tokens.delete(t); }
    const t = w.give(p); return J({ token_type: "Bearer", scope: "User.Read Mail.ReadWrite", expires_in: 3599, ext_expires_in: 3599, access_token: t.access, refresh_token: t.refresh });
  };
  return w;
}
export const tenantOf = (p) => "https://login.microsoftonline.com/" + TENANT[p.kind] + "/v2.0";

// ── GRAPH ──
const bytesOf = (b) => (typeof b === "string" ? new TextEncoder().encode(b) : b instanceof Uint8Array ? b : new Uint8Array(0));
async function graphAt(w, u, m, init) {
  const h = new Headers(init.headers), me = w.tokens.get((h.get("authorization") || "").replace("Bearer ", "")); if (!me) return no(401, "InvalidAuthenticationToken");
  if (m !== "GET" && m !== "DELETE" && init.body === undefined) return new Response("Length Required", { status: 411 });
  if (/\+/.test(u.search)) return no(400, "BadRequest", "a plus is no space");
  const path = u.pathname.replace(/^\/v1\.0/, ""), q = Object.fromEntries([...u.searchParams].map(([k, v]) => [k, v])), body = typeof init.body === "string" && init.body && /json/.test(h.get("content-type") || "") ? JSON.parse(init.body) : init.body, seg = path.split("/").slice(1).map(decodeURIComponent), x = { w, me, m, q, body, h, seg, path, text: /body-content-type="text"/.test(h.get("prefer") || ""), stays: /ImmutableId/.test(h.get("prefer") || "") };
  if (seg[0] !== "me") return no(404, "ResourceNotFound");
  if (seg.length === 1) return J({ id: me.id, displayName: me.name, mail: me.mail, userPrincipalName: me.upn });
  const part = { messages: mail, mailFolders: mail, sendMail: mail, calendar, calendars: calendar, events: calendar, calendarView: calendar, contacts, contactFolders: contacts, drive, todo, onenote }[seg[1]]; return part ? part(x) : no(400, "BadRequest", "Resource not found for the segment '" + seg[1] + "'.");
}
/** A list as Graph gives it, page by page. */
function paged({ q, w }, items, path, top = 10) {
  const n = Number(q.$top) || top, from = Number(q.$skip) || 0, next = from + n < items.length ? { "@odata.nextLink": "https://graph.microsoft.com/v1.0" + path + "?" + Object.entries({ ...q, $top: n, $skip: from + n }).map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&") } : {}; void w;
  return J({ value: items.slice(from, from + n), ...next });
}
const pick = (o, q) => (q.$select ? Object.fromEntries(Object.entries(o).filter(([k]) => k === "id" || k.startsWith("@") || q.$select.split(",").includes(k))) : o);
export const plainOf = (html) => String(html).replace(/<br>/g, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function mail({ w, me, m, q, body, seg, text, stays, h, path }) {
  if (!stays && seg[1] !== "sendMail" && m === "GET" && !/childFolders|mailFolders$/.test(path)) return no(400, "BadRequest", "ids would change");
  const shape = (x) => pick({ ...x, body: x.body && text && x.body.contentType === "HTML" ? { contentType: "text", content: plainOf(x.body.content) } : x.body, bodyPreview: plainOf((x.body || {}).content || "").slice(0, 255), hasAttachments: (x.attachments || []).some((a) => !a.isInline), attachments: undefined, folder: undefined }, q);
  if (seg[1] === "sendMail") { const s = body.message; if (!s.toRecipients.length && !s.ccRecipients.length && !s.bccRecipients.length) return no(400, "ErrorInvalidRecipients"); me.sent.push(s); return new Response(null, { status: 202 }); }
  if (seg[1] === "mailFolders" && (seg.length === 2 || seg[3] === "childFolders")) { const up = seg[2] || "", l = me.folders.filter((f) => (f.up || "") === up).map((f) => ({ ...f, childFolderCount: me.folders.filter((x) => x.up === f.id).length, unreadItemCount: me.mails.filter((x) => x.folder === f.id && !x.isRead).length, totalItemCount: me.mails.filter((x) => x.folder === f.id).length })); return paged({ q, w }, l, path); }
  if (seg[1] === "mailFolders" || seg.length === 2) {
    if (m === "POST") { const d = { id: "draft-" + ++me.n, isDraft: true, isRead: true, folder: "drafts", receivedDateTime: "2026-12-28T12:00:00Z", from: addr(me.upn, me.name), toRecipients: [], ccRecipients: [], bccRecipients: [], attachments: [], ...body }; me.mails.push(d); return J(shape(d), 201); }
    if (seg[1] === "mailFolders" && !me.folders.some((f) => f.id === seg[2])) return no(404, "ErrorFolderNotFound"); let l = me.mails.filter((x) => seg[1] === "messages" || x.folder === seg[2]);
    if (q.$search) {
      if (q.$filter || q.$orderby) return no(400, "SearchWithFilter", "The query parameter '$filter' is not supported with '$search'."); const s = /^"([\s\S]*)"$/.exec(q.$search); if (!s) return no(400, "BadRequest", "Syntax error"); const kql = s[1].replace(/\\"/g, "\"");
      if (w.noDays && /received/.test(kql)) return no(400, "BadRequest", "Syntax error: character ':' is not valid"); w.kql = kql;
      const has = (x, k, v) => { const P = (l2) => [].concat(l2 || []).map((y) => y.emailAddress.name + " " + y.emailAddress.address).join(" "), t = { from: P(x.from), to: P(x.toRecipients), subject: x.subject, "": [x.subject, (x.body || {}).content, P(x.from), P(x.toRecipients)].join(" ") }[k]; return v.toLowerCase().split(" ").every((y) => String(t).toLowerCase().includes(y)); };
      l = l.filter((x) => kql.split(" AND ").every((c) => { let y = /^received(>=|<=)(\d{4}-\d\d-\d\d)$/.exec(c); if (y) return y[1] === ">=" ? x.receivedDateTime.slice(0, 10) >= y[2] : x.receivedDateTime.slice(0, 10) <= y[2]; if (c === "hasAttachments:true") return (x.attachments || []).length > 0; y = /^(from|to|subject):"([^"]*)"$/.exec(c); return y ? has(x, y[1], y[2]) : c.replace(/^\(|\)$/g, "").split(" OR ").some((z) => has(x, "", z)); }));
    } else if (q.$filter) { const f = q.$filter.split(" and "); if (q.$orderby && !f[0].startsWith(q.$orderby.split(" ")[0])) return no(400, "InefficientFilter", "The restriction or sort order is too complex for this operation."); l = l.filter((x) => f.every((c) => { const [k, op, v] = c.split(" "), a = k === "hasAttachments" ? (x.attachments || []).length > 0 : x[k]; return op === "ge" ? a >= v : op === "lt" ? a < v : String(a) === v; })); }
    return paged({ q, w }, [...l].sort((a, b) => b.receivedDateTime.localeCompare(a.receivedDateTime)).map(shape), path);
  }
  const x = me.mails.find((y) => y.id === seg[2]); if (!x) return no(404, "ErrorItemNotFound", "The specified object was not found in the store."); const act = seg[3];
  if (!act) { if (m === "GET") return J(shape(x)); if (m === "PATCH") { Object.assign(x, body); return J(shape(x)); } return no(405, "no"); }
  if (act === "send") { if (!x.isDraft) return no(400, "ErrorInvalidOperation"); if (![...x.toRecipients, ...x.ccRecipients, ...x.bccRecipients].length) return no(400, "ErrorInvalidRecipients"); Object.assign(x, { isDraft: false, folder: "sentitems" }); me.sent.push(x); return new Response(null, { status: 202 }); }
  if (act === "move") { const f = me.folders.find((y) => y.id === body.destinationId); if (!f) return no(404, "ErrorFolderNotFound"); x.folder = f.id; return J(shape(x), 201); }
  if (act === "createReply" || act === "createForward") { const d = { id: "draft-" + ++me.n, isDraft: true, isRead: true, folder: "drafts", receivedDateTime: "2026-12-28T12:00:00Z", subject: (act === "createReply" ? "RE: " : "FW: ") + x.subject, from: addr(me.upn), toRecipients: act === "createReply" ? [x.from] : [], ccRecipients: [], bccRecipients: [], attachments: act === "createForward" ? [...(x.attachments || [])] : [], body: { contentType: "HTML", content: "<html><head></head><body class=\"a\"><hr>From: " + x.from.emailAddress.address + "<br>" + ((x.body || {}).content || "") + "</body></html>" } }; me.mails.push(d); return J(shape(d), 201); }
  if (act === "attachments") {
    if (seg[4] === "createUploadSession") { const id = "/mail-" + ++w.n; w.ups.set(id, { size: body.AttachmentItem.size, parts: [], done: (b) => { x.attachments.push({ id: "att-" + ++me.n, name: body.AttachmentItem.name, bytes: b }); return { id: "a" }; } }); return J({ uploadUrl: "https://up.contoso-files.test" + id, nextExpectedRanges: ["0-"] }, 201); }
    if (m === "POST") { const b = Uint8Array.from(Buffer.from(body.contentBytes, "base64")); if (b.length > 3_000_000) return no(413, "RequestEntityTooLarge"); x.attachments.push({ id: "att-" + ++me.n, name: body.name, bytes: b }); return J({ id: "a" }, 201); }
    if (!seg[4]) return paged({ q, w }, (x.attachments || []).map((a) => pick({ "@odata.type": "#microsoft.graph." + (a.kind || "file") + "Attachment", id: a.id, name: a.name, contentType: a.type || "application/octet-stream", size: (a.bytes || []).length, isInline: !!a.isInline }, q)), path);
    const a = x.attachments.find((y) => y.id === seg[4]); if (!a) return no(404, "ErrorItemNotFound"); if (seg[5] === "$value") return new Response(a.bytes); return J({ id: a.id, name: a.name, item: a.item });
  }
  void h; return no(400, "BadRequest");
}

const ms = (t) => Date.parse(t.dateTime + (/Z$/.test(t.dateTime) ? "" : "Z"));
/** A wall clock in a zone as UTC, as Outlook keeps it. */
function utc(t) { if (t.timeZone === "UTC") return { dateTime: t.dateTime.slice(0, 19) + ".0000000", timeZone: "UTC" }; const want = Date.parse(t.dateTime + "Z"); let at = want; for (let i = 0; i < 3; i++) { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: t.timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(at)).map((y) => [y.type, y.value])); at += want - Date.parse(p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute + ":" + p.second + "Z"); } return { dateTime: new Date(at).toISOString().slice(0, 19) + ".0000000", timeZone: "UTC" }; }
function calendar({ w, me, m, q, body, seg, text, path }) {
  const shape = (e) => { const { cal, ...o } = e; void cal; return pick({ ...o, start: e.isAllDay ? { dateTime: e.start.dateTime.slice(0, 19) + ".0000000", timeZone: "UTC" } : utc(e.start), end: e.isAllDay ? { dateTime: e.end.dateTime.slice(0, 19) + ".0000000", timeZone: "UTC" } : utc(e.end), body: e.body && text ? { contentType: "text", content: plainOf(e.body.content) } : e.body, bodyPreview: plainOf((e.body || {}).content || "").slice(0, 255) }, q); };
  if (seg[1] === "calendars" && seg.length === 2) return paged({ q, w }, me.calendars, path); const cal = seg[1] === "calendars" ? seg[2] : "cal-main", rest = seg[1] === "calendars" ? seg.slice(3) : seg[1] === "calendar" ? seg.slice(2) : seg.slice(1); if (!me.calendars.some((c) => c.id === cal)) return no(404, "ErrorItemNotFound");
  if (rest[0] === "calendarView") { if (!q.startDateTime || !q.endDateTime) return no(400, "ErrorInvalidParameter"); const a = Date.parse(q.startDateTime), b = Date.parse(q.endDateTime); return paged({ q, w }, me.events.filter((e) => (e.cal || "cal-main") === cal && e.type !== "seriesMaster").map((e) => [e, shape({ ...e })]).filter(([e]) => { const s = e.isAllDay ? e.start : utc(e.start), t = e.isAllDay ? e.end : utc(e.end); return ms(s) < b && ms(t) > a; }).sort((x, y) => x[0].start.dateTime.localeCompare(y[0].start.dateTime)).map((y) => y[1]), path); }
  if (rest[0] === "getSchedule") { if (me.kind !== "work") return no(403, "ErrorAccessDenied"); return J({ value: body.schedules.map((s) => (me.busy[s] ? { scheduleId: s, availabilityView: "", scheduleItems: me.busy[s].map(([a, b, status = "busy"]) => ({ status, start: { dateTime: a + ":00.0000000", timeZone: "UTC" }, end: { dateTime: b + ":00.0000000", timeZone: "UTC" } })) } : { scheduleId: s, error: { responseCode: "ErrorMailRecipientNotFound" } })) }); }
  if (rest[0] !== "events") return no(400, "BadRequest");
  if (m === "POST" && rest.length === 1) { if (body.isAllDay && !/T00:00:00$/.test(body.start.dateTime)) return no(400, "ErrorPropertyValidationFailure"); const e = { id: "ev-" + ++me.n, cal, isOrganizer: true, organizer: addr(me.upn, me.name), attendees: [], type: body.recurrence ? "seriesMaster" : "singleInstance", showAs: "busy", isCancelled: false, ...body }; me.events.push(e); if (e.attendees.length) me.told.push(["invited", e.subject, e.attendees.map((a) => a.emailAddress.address)]); return J(shape(e), 201); }
  const e = me.events.find((y) => y.id === rest[1]); if (!e) return no(404, "ErrorItemNotFound"); const act = rest[2];
  if (!act && m === "GET") return J(shape(e)); if (!act && m === "PATCH") { Object.assign(e, body); if (e.attendees.length) me.told.push(["updated", e.subject, e.attendees.map((a) => a.emailAddress.address)]); return J(shape(e)); } if (!act && m === "DELETE") { me.events.splice(me.events.indexOf(e), 1); return new Response(null, { status: 204 }); }
  if (act === "cancel") { if (!e.isOrganizer) return no(400, "ErrorAccessDenied", "Your request can't be completed. You need to be an organizer to cancel a meeting."); me.events.splice(me.events.indexOf(e), 1); me.told.push(["cancelled", e.subject, body.comment || ""]); return new Response(null, { status: 202 }); }
  if (["accept", "tentativelyAccept", "decline"].includes(act)) { if (e.isOrganizer) return no(400, "ErrorInvalidRequest"); if (e.responseRequested === false) return no(400, "ErrorInvalidRequest", "Your request can't be completed. The meeting organizer hasn't requested a response."); me.told.push([act, e.subject, body.comment || "", body.sendResponse]); return new Response(null, { status: 202 }); } return no(400, "BadRequest");
}

function contacts({ w, me, m, q, body, seg, path }) {
  if (seg[1] === "contactFolders") return seg.length === 2 ? paged({ q, w }, me.contactFolders || [], path) : paged({ q, w }, me.contacts.filter((c) => c.folder === seg[2]).map((c) => pick(c, q)), path);
  if (seg.length === 2) { if (m === "GET") return paged({ q, w }, me.contacts.filter((c) => !c.folder).map((c) => pick(c, q)), path); const c = { id: "con-" + ++me.n, ...body }; me.contacts.push(c); return J(c, 201); } const c = me.contacts.find((y) => y.id === seg[2]); if (!c) return no(404, "ErrorItemNotFound"); if (m === "PATCH") Object.assign(c, body); return J(pick(c, q));
}
function todo({ w, me, m, q, body, seg, path }) {
  if (seg[2] !== "lists") return no(400, "BadRequest"); if (seg.length === 3) return paged({ q, w }, me.lists, path); if (!me.lists.some((l) => l.id === seg[3])) return no(404, "itemNotFound", "no list");
  if (seg.length === 5 && m === "GET") return paged({ q, w }, me.tasks.filter((t) => t.list === seg[3] && (q.$filter !== "status ne 'completed'" || t.status !== "completed")), path); if (seg.length === 5) { const t = { id: "task-" + ++me.n, list: seg[3], status: "notStarted", importance: "normal", isReminderOn: false, ...body }; me.tasks.push(t); return J(t, 201); }
  const t = me.tasks.find((y) => y.id === seg[5]); if (!t) return no(404, "itemNotFound", "no task"); if (m === "PATCH") Object.assign(t, body); return J(t);
}
function onenote({ w, me, m, q, body, seg, path, h }) {
  const inner = (up) => me.books.flatMap(function all(b) { return b.id === up ? [b] : (b.sectionGroups || []).flatMap(all); })[0], bare = (s) => ({ id: s.id, displayName: s.displayName });
  if (seg[2] === "notebooks") return paged({ q, w }, me.books.map((b) => ({ id: b.id, displayName: b.displayName, sections: (b.sections || []).map(bare), sectionGroups: (b.sectionGroups || []).map(bare) })), path); if (seg[2] === "sectionGroups") { const g = inner(seg[3]); return g ? paged({ q, w }, (g[seg[4]] || []).map(bare), path) : no(404, "20102"); }
  const out = (p) => ({ id: p.id, title: p.title, lastModifiedDateTime: p.changed, parentSection: { id: p.section, displayName: p.sectionName } }), sorted = (l) => [...l].sort((a, b) => b.changed.localeCompare(a.changed)).map(out); if (Number(q.$top) > 100) return no(400, "20129");
  if (seg[2] === "sections" && m === "GET") return paged({ q, w }, sorted(me.pages.filter((p) => p.section === seg[3])), path, 20);
  if (seg[2] === "sections") { if (!/text\/html/.test(h.get("content-type"))) return no(400, "20133"); const p = { id: "page-" + ++me.n, title: plainOf((/<title>([^<]*)<\/title>/.exec(body) || [])[1] || ""), section: seg[3], sectionName: "x", changed: "2026-12-28T12:00:00Z", html: body }; me.pages.push(p); return J(out(p), 201); }
  if (seg.length === 3) return w.many ? no(400, "20266", "The number of maximum sections is exceeded for this request.") : paged({ q, w }, sorted(me.pages), path, 20); const p = me.pages.find((y) => y.id === seg[3]); if (!p) return no(404, "20102", "The specified resource ID does not exist.");
  if (seg[4] === "content") { if (m === "GET") return new Response(p.html, { headers: { "content-type": "text/html" } }); for (const c of body) { if (c.target !== "body" || c.action !== "append") return no(400, "20134"); p.html = p.html.replace("</body>", c.content + "</body>"); } return new Response(null, { status: 204 }); } return J(out(p));
}

// ── ONEDRIVE ──
/** A file put in somebody's OneDrive. */
export function put(me, path, bytes, more = {}) { const p = path.replace(/^\//, ""), dirs = p.split("/").slice(0, -1); dirs.forEach((_, i) => { const d = dirs.slice(0, i + 1).join("/"); if (!me.files.has(d)) me.files.set(d, { id: "dir-" + ++me.n, folder: true, tag: "\"d" + me.n + "\"" }); }); const old = me.files.get(p); me.files.set(p, bytes === null ? { id: "dir-" + ++me.n, folder: true, tag: "\"d" + me.n + "\"" } : { id: old ? old.id : "file-" + ++me.n, tag: "\"v" + ++me.n + "\"", bytes: bytesOf(bytes), ...more }); return me.files.get(p); }
const inside = (me, p) => [...me.files].filter(([k]) => k && k.startsWith(p ? p + "/" : "") && !k.slice(p ? p.length + 1 : 0).includes("/"));
function drive({ w, me, m, q, body, seg, h, path }) {
  if (seg.length === 2) return J({ id: "drive-1", driveType: me.kind === "work" ? "business" : "personal" });
  // (Where a path ends: at a ":" of its own.)
  let key = null, rest = [];
  if (seg[2] === "root" || seg[2] === "root:") { if (seg[2] === "root") { key = ""; rest = seg.slice(3); } else { const end = seg.findIndex((s, i) => i > 2 && s.endsWith(":")); key = (end < 0 ? seg.slice(3) : seg.slice(3, end + 1)).join("/").replace(/:$/, ""); rest = end < 0 ? [] : seg.slice(end + 1); } }
  else if (/^root\b/.test(seg[2])) { key = ""; rest = seg.slice(3); } else if (seg[2] === "items") { const f = [...me.files].find(([, v]) => v.id === seg[3]); key = f ? f[0] : null; rest = seg.slice(4); if (!f) return no(404, "itemNotFound"); }
  const f = me.files.get(key), name = key ? key.split("/").pop() : "root", up = key ? key.split("/").slice(0, -1).join("/") : "", act = rest[0] || "", want = h.get("if-match"), stale = want && f && want !== f.tag;
  const item = (k, v, bare = false) => { const d = "/f-" + v.id + v.tag; if (v.bytes) w.downs.set(encodeURI(d).replace(/"/g, "%22"), v); return { id: v.id, name: k ? k.split("/").pop() : "root", size: v.bytes ? v.bytes.length : 0, eTag: v.tag, lastModifiedDateTime: v.changed || "2026-12-20T10:00:00Z", ...(k ? {} : { root: {} }), ...(v.folder ? { folder: { childCount: inside(me, k).length } } : { file: { mimeType: v.type || "application/octet-stream" }, "@microsoft.graph.downloadUrl": "https://down.contoso-files.test" + d }), ...(bare && me.kind === "work" ? {} : { parentReference: { path: "/drive/root:" + (k.includes("/") ? "/" + encodeURI(k.split("/").slice(0, -1).join("/")) : ""), id: "x" } }) }; };
  const search = /^search\(q='([\s\S]*)'\)$/.exec(act); if (search) { const s = search[1].replace(/''/g, "'").toLowerCase(); return paged({ q, w }, [...me.files].filter(([k, v]) => k && (k.toLowerCase().includes(s) || (v.bytes && new TextDecoder().decode(v.bytes).toLowerCase().includes(s)))).map(([k, v]) => item(k, v, true)), path, 200); }
  if (act === "createUploadSession") { if (stale) return no(412, "resourceModified"); if (f && f.locked) return no(423, "resourceLocked"); const how = ((body || {}).item || {})["@microsoft.graph.conflictBehavior"] || "fail"; if (f && how === "fail") return no(409, "nameAlreadyExists", "An item with the same name already exists under the parent"); const id = "/file-" + ++w.n; w.ups.set(id, { size: null, parts: [], unit: 327_680, done: (b) => { if (f && me.files.get(key) && me.files.get(key).tag !== f.tag) return no(412, "resourceModified"); const now = put(me, key, b); return item(key, now); } }); return J({ uploadUrl: "https://up.contoso-files.test" + id, expirationDateTime: "2030-01-01T00:00:00Z" }); }
  if (act === "content" && m === "PUT") { if (stale) return no(412, "resourceModified"); return J(item(key, put(me, key, bytesOf(body))), 201); }
  if (!f) return no(404, "itemNotFound", "The resource could not be found.");
  if (act === "content") return new Response(null, { status: 302, headers: { location: item(key, f)["@microsoft.graph.downloadUrl"] } });
  if (act === "children") { if (m === "GET") return paged({ q, w }, inside(me, key).map(([k, v]) => item(k, v)), path, 200); const p = (key ? key + "/" : "") + body.name; if (me.files.has(p)) return no(409, "nameAlreadyExists"); return J(item(p, put(me, p, null)), 201); }
  if (act === "createLink") { if (body.scope === "organization" && me.kind !== "work") return no(400, "invalidRequest"); if (body.scope === "anonymous" && me.noLinks) return no(403, "accessDenied", "Sharing has been disabled"); f.shared = body; return J({ link: { type: body.type, scope: body.scope, webUrl: "https://files.contoso.test/s/" + f.id } }, 201); }
  if (act === "workbook") return me.kind === "work" ? book({ w, me, m, q, body, rest: rest.slice(1), f, path }) : no(403, "AccessDenied", "Could not obtain a WAC access token."); if (act) return no(400, "invalidRequest", act);
  if (m === "GET") return J(item(key, f)); if (stale) return no(412, "resourceModified", "ETag does not match"); if (f.locked) return no(423, "resourceLocked");
  const all = [...me.files].filter(([k]) => k === key || k.startsWith(key + "/")); if (m === "DELETE") { for (const [k] of all) me.files.delete(k); me.bin = [...(me.bin || []), key]; return new Response(null, { status: 204 }); }
  const dir = body.parentReference ? [...me.files].find(([, v]) => v.id === body.parentReference.id)[0] : up, to = (dir ? dir + "/" : "") + (body.name || name); if (me.files.has(to)) return no(409, "nameAlreadyExists"); for (const [k, v] of all) { me.files.delete(k); me.files.set(to + k.slice(key.length), v); } return J(item(to, f));
}
async function upAt(w, u, m, init) {
  if (new Headers(init.headers).get("authorization")) return no(401, "unauthenticated"); const s = w.ups.get(u.pathname); if (!s) return no(404, "itemNotFound"); if (m === "DELETE") { w.ups.delete(u.pathname); return new Response(null, { status: 204 }); } const have = s.parts.reduce((n, p) => n + p.length, 0); if (m === "GET") return J({ nextExpectedRanges: [have + "-"] });
  const r = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(new Headers(init.headers).get("content-range") || ""), b = bytesOf(init.body); if (!r || Number(r[2]) - Number(r[1]) + 1 !== b.length || (s.size && Number(r[3]) !== s.size)) return no(400, "invalidRequest"); if (Number(r[1]) !== have) return no(416, "invalidRange"); if (s.unit && Number(r[2]) + 1 < Number(r[3]) && b.length % s.unit) return no(400, "invalidRequest", "not a multiple of 320 KiB"); if (b.length >= 60 * 1024 * 1024) return no(413, "tooLarge");
  s.parts.push(b); if (have + b.length < Number(r[3])) return J({ nextExpectedRanges: [have + b.length + "-"] }, 202); w.ups.delete(u.pathname); const done = s.done(new Uint8Array(Buffer.concat(s.parts))); return done instanceof Response ? done : J(done, 201);
}
// ── EXCEL, FOR WORK ── (a file's `book`: { sheet: { cells: { A1: value }, tables: [{ id, name, ref }], charts: [{ name }] } }; `asked`: every change, as it was asked)
const col = (s) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0), letter = (n) => (n > 26 ? letter(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26)), area = (s) => { const [, a, b, c, d] = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(s); return [col(a), +b, col(c || a), +(d || b)]; };
const whole = (s) => /^(?:\d+:\d+|[A-Z]+:[A-Z]+)$/.test(s), none = () => new Response(null, { status: 204 }), only = (o, ...keys) => Object.keys(o || {}).every((k) => keys.includes(k)), oneOf = (v, l) => v === undefined || l.split(" ").includes(v), HEX = /^#[0-9A-F]{6}$/;
/** What Excel takes for how cells look: each part with its own words (documentation: rangeformat, rangefont, rangefill, rangeborder). */
function looks(m, rest, b) {
  const [is, side] = rest; if (!is) return m === "PATCH" && only(b, "columnWidth", "rowHeight", "horizontalAlignment", "verticalAlignment", "wrapText") && oneOf(b.horizontalAlignment, "General Left Center Right Fill Justify") && oneOf(b.verticalAlignment, "Top Center Bottom Justify");
  if (is === "font") return m === "PATCH" && only(b, "bold", "italic", "underline", "size", "color", "name") && oneOf(b.underline, "None Single Double") && (!b.color || HEX.test(b.color)); if (is === "fill") return side === "clear" ? m === "POST" : m === "PATCH" && only(b, "color") && HEX.test(b.color); if (/^autofit(?:Columns|Rows)$/.test(is)) return m === "POST";
  return is === "borders" && m === "PATCH" && oneOf(side, "EdgeTop EdgeBottom EdgeLeft EdgeRight InsideVertical InsideHorizontal") && only(b, "style", "weight", "color") && oneOf(b.style, "None Continuous Dash DashDot DashDotDot Dot Double SlantDashDot") && oneOf(b.weight, "Hairline Thin Medium Thick") && (!b.color || HEX.test(b.color));
}
function book({ w, m, q, body, rest, f, path }) {
  const b = f.book, bad = (why = "InvalidArgument") => no(400, "InvalidArgument", why); if (rest[0] !== "worksheets") return no(400, "BadRequest"); if (m !== "GET") (f.asked = f.asked || []).push([m, rest.join("/"), body]);
  const sheetOut = (n) => ({ id: "{" + Object.keys(b).indexOf(n) + "}", name: n, position: Object.keys(b).indexOf(n), visibility: b[n].hidden ? "Hidden" : "Visible" }), put = (l) => { for (const k of Object.keys(b)) delete b[k]; for (const [k, v] of l) b[k] = v; };
  if (rest.length === 1) return paged({ q, w }, Object.keys(b).map(sheetOut), path, 100); if (rest[1] === "add" && m === "POST") { if (b[body.name]) return no(409, "ItemAlreadyExists"); b[body.name] = { cells: {} }; return J(sheetOut(body.name), 201); }
  const s = b[rest[1]]; if (!s) return no(404, "ItemNotFound"); const act = rest[2] || "";
  if (!act) { if (m === "DELETE") { delete b[rest[1]]; return none(); } if (m !== "PATCH" || !only(body, "name", "position", "visibility") || !oneOf(body.visibility, "Visible Hidden VeryHidden")) return bad(); let l = Object.entries(b); const mine = l.find(([k]) => k === rest[1]); if (body.name) mine[0] = body.name; if (body.position !== undefined) { l = l.filter((x) => x !== mine); l.splice(body.position, 0, mine); } if (body.visibility) s.hidden = body.visibility !== "Visible"; put(l); return J(sheetOut(mine[0])); }
  const grid = ([c1, r1, c2, r2]) => { const g = Array.from({ length: r2 - r1 + 1 }, (_, i) => Array.from({ length: c2 - c1 + 1 }, (_2, k) => s.cells[letter(c1 + k) + (r1 + i)] ?? "")); return { address: rest[1] + "!" + letter(c1) + r1 + (c1 === c2 && r1 === r2 ? "" : ":" + letter(c2) + r2), values: g.map((r) => r.map((v) => (v && v.f ? v.v : v && v.t ? v.v : v))), text: g.map((r) => r.map((v) => String(v && v.t ? v.t : v && v.f ? v.v : v))), formulas: g.map((r) => r.map((v) => (v && v.f ? v.f : v && v.t ? v.v : v))) }; };
  // (A text after a quote is a text, whatever it looks like; one without is read as if typed.)
  const typed = (v) => (typeof v !== "string" ? v : v[0] === "'" ? v.slice(1) : v[0] === "=" ? { f: v, v: 0 } : /^-?\d+(?:\.\d+)?$/.test(v) ? Number(v) : v), write = (at, rows) => rows.forEach((r, i) => r.forEach((v, k) => { if (v === null) return; const a = letter(at[0] + k) + (at[1] + i); if (v === "") delete s.cells[a]; else s.cells[a] = typed(v); }));
  if (act.startsWith("usedRange")) { const k = Object.keys(s.cells); return J(grid(k.length ? [Math.min(...k.map((x) => area(x)[0])), Math.min(...k.map((x) => area(x)[1])), Math.max(...k.map((x) => area(x)[0])), Math.max(...k.map((x) => area(x)[1]))] : [1, 1, 1, 1])); }
  const r = /^range\(address='([^']+)'\)$/.exec(act); if (r) {
    const all = whole(r[1]), how = rest[3] || ""; if (m !== "GET" && s.locked) return no(403, "AccessDenied", "The sheet is protected");
    if (how === "insert" || how === "delete") return m === "POST" && oneOf(body.shift, how === "insert" ? "Down Right" : "Up Left") && body.shift ? (how === "insert" ? J({ address: r[1] }) : none()) : bad(); if (how === "format") return looks(m, rest.slice(4), body) ? (rest[4] === "fill" && rest[5] || /^autofit/.test(rest[4] || "") ? none() : J(body)) : bad();
    if (all) return bad("unbounded"); const at = area(r[1]), g = grid(at);
    if (how === "clear") { if (!oneOf(body.applyTo, "All Formats Contents")) return bad(); if (body.applyTo !== "Formats") write(at, g.values.map((l) => l.map(() => ""))); return none(); } if (how === "merge") return typeof body.across === "boolean" ? none() : bad(); if (how === "unmerge") return none();
    if (how === "sort") { if (rest[4] !== "apply" || !Array.isArray(body.fields) || !body.fields.every((x) => Number.isInteger(x.key) && x.key <= at[2] - at[0] && typeof x.ascending === "boolean")) return bad(); const from = body.hasHeaders ? 1 : 0, l = g.formulas.slice(from); l.sort((x, y) => { for (const k of body.fields) { if (x[k.key] === y[k.key]) continue; return (x[k.key] < y[k.key] ? -1 : 1) * (k.ascending ? 1 : -1); } return 0; }); write([at[0], at[1] + from], l); return none(); }
    if (how) return no(400, "BadRequest"); if (m === "GET") return J(g); if (body.numberFormat !== undefined) return J(g); if (!body.values || body.values.length !== at[3] - at[1] + 1 || body.values.some((x) => x.length !== at[2] - at[0] + 1)) return bad(); write(at, body.values); return J(grid(at));
  }
  if (act === "tables") {
    const t = s.tables = s.tables || []; if (rest.length === 3) return paged({ q, w }, t, path, 100); if (rest[3] === "add") { if (typeof body.hasHeaders !== "boolean" || t.some((y) => y.ref === body.address)) return bad(); const x = { id: String(t.length + 1), name: "Table" + (t.length + 1), ref: body.address }; t.push(x); return J(x, 201); } const x = t.find((y) => y.id === rest[3]); if (!x) return no(404, "ItemNotFound"); const [c1, , c2, r2] = area(x.ref);
    if (!rest[4]) { if (m !== "PATCH") return bad(); Object.assign(x, body); return J(x); } if (rest[4] === "range") return J({ address: rest[1] + "!" + x.ref }); if (rest[4] === "clearFilters") { x.filters = {}; return none(); }
    if (rest[4] === "columns") { if (!rest[5]) return paged({ q, w }, Array.from({ length: c2 - c1 + 1 }, (_, i) => ({ id: String(i + 11), index: i, name: "c" + i })), path, 100); const k = body.criteria || {}; if (rest[6] !== "filter" || rest[7] !== "apply" || !oneOf(k.filterOn, "Values Custom") || (k.filterOn === "Values" ? !Array.isArray(k.values) : typeof k.criterion1 !== "string" || (k.criterion2 !== undefined && !/^(?:And|Or)$/.test(k.operator)))) return bad(); (x.filters = x.filters || {})[Number(rest[5]) - 11] = k; return none(); }
    if (body.values.some((y) => y.length !== c2 - c1 + 1)) return bad(); write([c1, r2 + 1], body.values); x.ref = x.ref.replace(/\d+$/, String(r2 + body.values.length)); return J({ index: 1 }, 201);
  }
  if (act === "charts") {
    const l = s.charts = s.charts || []; if (rest.length === 3) return paged({ q, w }, l, path, 100); if (rest[3] === "add") { if (!oneOf(body.type, "ColumnClustered BarClustered Line Pie Area XYScatter") || !body.type || !oneOf(body.seriesBy, "Auto Columns Rows") || !area(body.sourceData)) return bad(); const x = { id: "{c" + l.length + "}", name: "Chart " + (l.length + 1), type: body.type, data: body.sourceData }; l.push(x); return J(x, 201); } const x = l.find((y) => y.name === rest[3]); if (!x) return no(404, "ItemNotFound");
    if (!rest[4]) { if (m !== "DELETE") return bad(); l.splice(l.indexOf(x), 1); return none(); } if (rest[4] === "setPosition") { if (!body.startCell || !only(body, "startCell", "endCell")) return bad(); x.at = body; return none(); } if (rest[4] === "setData") { if (!area(body.sourceData)) return bad(); x.data = body.sourceData; return none(); } if (rest[4] === "title" && m === "PATCH" && only(body, "text", "visible")) { x.title = body.visible ? body.text : ""; return J(body); } return bad();
  }
  if (act === "protection") { if (m === "GET") return J({ protected: !!s.guard }); if (rest[3] === "protect") { if (s.guard) return no(400, "AccessDenied"); s.guard = "open"; return none(); } if (rest[3] === "unprotect") { if (s.guard === "password") return no(403, "AccessDenied"); s.guard = ""; return none(); } } return no(400, "BadRequest");
}

/** The tools as the connector code asks them: call(name, args) → { text, error, content }, with this person's sign-in. */
export function toolsOf(w, me = w.people[0]) {
  const server = ownServer(MICROSOFT_URL), token = w.give(me).access, ask = async (method, params) => { const r = await server({ method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }, { fetchFn: w.fetchFn }); return r.ok ? (await r.json()).result : { status: r.status }; };
  return Object.assign(async (name, args = {}) => { const r = await ask("tools/call", { name, arguments: args }); return r.status ? r : { text: r.content[0].text, error: !!r.isError, content: r.content }; }, { ask, token });
}
export const idIn = (text, n = 0) => [...text.matchAll(/\bid: (\S+)/gi)][n][1];
