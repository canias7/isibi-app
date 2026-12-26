// WHAT MATE MAY ASK OF A PHONE, AT EACH LIMIT (2026-12-26; container/ and src/gloopy-phonetools.mjs): exactly at it, one over, empty and of
// the wrong kind. What would be written or sent is never cut without a word.
import { test } from "node:test";
import assert from "node:assert/strict";
import { phoneAsk, cleanAnswer, localTime, phoneNumber, PHOTO_MAX, ASK_MS } from "../container/gloopy-phonetools.mjs";
import { phonePage, phoneJob, readPhones, PHONES_MAX, OPEN_MAX, REACH_MS } from "../src/gloopy-phonetools.mjs";
import { cleanNative } from "../src/coder-push-native.mjs";
import { parseRange, DESKTOP_FILE_PATH } from "../src/coder-desktop-dl.mjs";

const ok = (n, a) => assert.equal(phoneAsk(n, a).error, undefined, n + " " + JSON.stringify(a).slice(0, 90)), no = (n, a, re) => assert.match(phoneAsk(n, a).error || "taken", re, n + " " + JSON.stringify(a).slice(0, 90));
const EV = { op: "add", title: "t", start: "2026-12-29T09:00" }, S = (n) => "x".repeat(n);

test("H20-18 what is written or sent: whole at the limit, refused in words one over", () => {
  for (const [n, a, k, most] of [["phone_open", { op: "message", to: "+15551234" }, "text", 1600], ["phone_calendar", EV, "title", 200], ["phone_calendar", EV, "place", 300], ["phone_calendar", EV, "notes", 4000], ["phone_calendar", { op: "change", id: "1" }, "notes", 4000], ["phone_reminders", { op: "add", title: "t" }, "title", 300], ["phone_reminders", { op: "add", title: "t" }, "notes", 4000], ["phone_open", { op: "map" }, "place", 300]]) {
    ok(n, { ...a, [k]: S(most) }); assert.equal(phoneAsk(n, { ...a, [k]: S(most) }).args[k].length, most); no(n, { ...a, [k]: S(most + 1) }, new RegExp(k + " is over " + most.toLocaleString("en-US") + " characters")); no(n, { ...a, [k]: S(most * 20) }, /is over/);
  }
  ok("phone_location", { why: S(120) }); no("phone_location", { why: S(121) }, /why is over 120/); ok("phone_alarm", { op: "timer", minutes: 1, label: S(80) }); no("phone_alarm", { op: "timer", minutes: 1, label: S(81) }, /label is over 80/);
});
test("H20-19 numbers, times and ops: the smallest, the largest, one over, missing and of the wrong kind", () => {
  const T = "phone_alarm", C = "phone_calendar";
  for (const m of [1 / 60, 0.5, 1440, "5"]) ok(T, { op: "timer", minutes: m }); for (const m of [0, -1, 1440.01, "soon", undefined, null, NaN, Infinity, {}]) no(T, { op: "timer", minutes: m }, /up to 1440/);
  for (const n of [0, 40320, "10"]) ok(C, { ...EV, alert: n }); for (const n of [-1, 40321, "x", {}]) no(C, { ...EV, alert: n }, /4 weeks/); assert.equal("alert" in phoneAsk(C, { ...EV, alert: "" }).args, false);
  ok(C, { op: "see", from: "2026-12-01", to: "2027-02-01" }); no(C, { op: "see", from: "2026-12-01", to: "2027-02-02" }, /62 days/); ok(C, { op: "see", from: "2026-12-01", to: "2026-12-01" }); no(C, { op: "see", from: "2026-12-02", to: "2026-12-01" }, /after from/); no(C, { op: "see", from: "2026-12-01" }, /from and to/); no(C, { op: "see" }, /from and to/);
  for (const [s, w] of [["2026-02-29", ""], ["2028-02-29", "2028-02-29"], ["2026-12-26T23:59", "2026-12-26T23:59"], ["2026-12-26T24:00", ""], ["2026-12-26 09:00:30", "2026-12-26T09:00"], ["2026-13-01", ""], ["1970-01-01", ""], ["2099-12-31", "2099-12-31"], ["2100-01-01", ""], ["2026-12-26T09:00Z", ""], ["tomorrow", ""], [null, ""], [5, ""]]) assert.equal(localTime(s), w, String(s));
  no(C, { ...EV, end: "2026-12-29T08:59" }, /after start/); ok(C, { ...EV, end: "2026-12-29T09:00" }); no(C, { ...EV, end: "2026-12-30" }, /both/); no(T, { op: "alarm", at: "2026-12-26" }, /with its time/);
  for (const [s, w] of [["12", "12"], ["1", ""], ["+1 (555) 123-4567", "+15551234567"], ["1".repeat(16), "1".repeat(16)], ["1".repeat(17), ""], ["*#06#", ""], ["911,,1", ""], [null, ""]]) assert.equal(phoneNumber(s), w, String(s));
  for (const n of ["phone_calendar", "phone_reminders", "phone_alarm", "phone_open"]) for (const a of [undefined, null, "x", [], {}, { op: "" }, { op: "format" }, { op: ["add"] }]) assert.ok(phoneAsk(n, a).error, n + " " + JSON.stringify(a)); assert.ok(phoneAsk("phone_nothing", {}).error); assert.ok(phoneAsk("phone_photo", {}).error); assert.ok(phoneAsk("phone_contacts", { all: "yes" }).error);
});
test("H20-20 the phone's answer and its photo at the server's size", () => {
  const pic = (n) => ({ photo: "data:image/jpeg;base64," + "A".repeat(n) }); assert.equal(cleanAnswer("photo.ask", pic(PHOTO_MAX)).bad, undefined); assert.equal(cleanAnswer("photo.ask", pic(PHOTO_MAX + 4)).bad, true); for (const x of [null, {}, { photo: 5 }, { photo: "data:image/svg+xml;base64,AAAA" }, { photo: "data:image/jpeg;base64," }]) assert.equal(cleanAnswer("photo.ask", x).bad, true);
  const l = cleanAnswer("calendar.see", { events: Array.from({ length: 201 }, () => ({ id: 1, title: S(300), notes: S(500), start: "2026-12-26" })) }).events; assert.deepEqual([l.length, l[0].title.length, l[0].notes.length], [200, 200, 400]); assert.deepEqual(cleanAnswer("calendar.see", { events: "x" }), { events: [], more: false });
  for (const [la, lo, bad] of [[90, 180], [-90, -180], [90.1, 0, 1], [0, 180.1, 1], ["x", 0, 1], [null, null, 1], [0, 0]]) assert.equal(!!cleanAnswer("location.now", { lat: la, lon: lo }).bad, !!bad, la + "," + lo);
});
test("H20-21 phones and requests at once: five and five; a phone's id, secret and kind; the 45 seconds it counts as open", async () => {
  const kept = new Map(); let tag = 0; const bucket = { get: async (k) => { const v = kept.get(k); return v ? { ...v, httpEtag: v.etag, json: async () => JSON.parse(v.t), text: async () => v.t } : null; }, put: async (k, t, o) => { const v = kept.get(k), c = o && o.onlyIf; if (c && c.etagMatches && (!v || v.etag !== c.etagMatches)) return null; kept.set(k, { t: String(t), etag: "e" + ++tag }); return { etag: "e" + tag }; }, delete: async (k) => { kept.delete(k); } };
  let t = 1e12; const now = () => t, at = (path, body, o = {}) => phonePage({ bucket, uid: "u", method: "POST", path: [path], body, now, ...o }), one = (n, o = {}) => ({ id: String(n).padStart(16, "0"), key: "a".repeat(64), platform: "ios", things: { calendar: "on" }, ...o });
  for (const b of [undefined, null, "x", {}, one(1, { id: "0".repeat(15) }), one(1, { id: "0".repeat(17) }), one(1, { id: "G".repeat(16) }), one(1, { key: "a".repeat(63) }), one(1, { key: "a".repeat(65) }), one(1, { platform: "windows" })]) assert.equal((await at("beat", b)).status, 400, JSON.stringify(b));
  for (let i = 1; i <= PHONES_MAX + 1; i++) { t += 1000; assert.equal((await at("beat", one(i, { name: S(200) }))).status, 200); } const l = await readPhones(bucket, "u", t); assert.deepEqual([l.length, l[0].id.slice(-1), l[0].name.length], [PHONES_MAX, "2", 60]); assert.equal((await at("take", { ...one(1), ask: "ph" + "0".repeat(20) })).status, 403);
  const job = { uid: "u", chat: "gloopy-main", turn: 1 }, add = () => phoneJob({ bucket, job, body: { op: "ask", tool: "phone_calendar", act: "calendar.add", args: { title: "t", start: "2026-12-29T09:00" } }, now, sleep: async () => { t += 1000; } });
  for (let i = 0; i < OPEN_MAX; i++) assert.ok((await add()).id, "request " + i); assert.equal((await add()).error, "many"); t += ASK_MS; assert.notEqual((await add()).error, "many", "those over no longer count");
  await at("beat", one(6)); const seen = t; for (const [d, open] of [[REACH_MS - 1, true], [REACH_MS, false]]) { t = seen + d; assert.equal((await phonePage({ bucket, uid: "u", method: "GET", path: [], now })).body.phones.find((p) => /6$/.test(p.id)).open, open); }
  assert.equal((await at("nothing", { ...one(6), ask: "ph" + "0".repeat(20) })).status, 404); assert.equal((await phonePage({ bucket, uid: "u", method: "PUT", path: [], now })).status, 404); assert.equal((await phonePage({ bucket, uid: "u", method: "DELETE", path: ["nobody"], now })).status, 200);
});
test("H20-22 a phone's address for notifications, and an installer's version and parts, at their sizes", () => {
  for (const [n, len, c, y] of [["ios", 64, "a", 1], ["ios", 63, "a"], ["ios", 200, "a", 1], ["ios", 201, "a"], ["ios", 64, "g"], ["android", 60, "a", 1], ["android", 59, "a"], ["android", 400, ":", 1], ["android", 401, "a"], ["android", 60, "/"], ["windows", 64, "a"]]) assert.equal(!!cleanNative({ native: n, token: c.repeat(len) }), !!y, n + len); for (const x of [null, 5, {}, { native: "ios" }, { native: "ios", token: 5 }]) assert.equal(cleanNative(x), null);
  for (const [v, y] of [["0.1.1", 1], ["999999.999999.999999999", 1], ["1000000.1.1"], ["1.1.1000000000"], ["1.1"], ["a.b.c"], ["1.1.1-x"]]) assert.equal(DESKTOP_FILE_PATH.test("/download/files/" + v + "/GoFarther-mac.dmg"), !!y, v);
  for (const [h, w] of [["", null], ["bytes=0-0", [0, 1]], ["bytes=0-99", [0, 100]], ["bytes=0-100", [0, 100]], ["bytes=99-", [99, 1]], ["bytes=100-", "bad"], ["bytes=-1", [99, 1]], ["bytes=-0", "bad"], ["bytes=-500", [0, 100]], ["bytes=5-4", "bad"], ["bytes=x", "bad"], ["bytes=0-" + "9".repeat(400), [0, 100]]]) { const r = parseRange(h, 100); assert.deepEqual(r && r.length ? (r === "bad" ? r : [r.offset, r.length]) : r, w, h); }
});
