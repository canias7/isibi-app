// NOTIFICATIONS FOR THE IPHONE AND ANDROID APPS (2026-12-25), beside the browsers' (coder-push.mjs). A phone app can't use the
// browser's push service, so the same message goes through Apple's (APNs) or Google's (Firebase Cloud Messaging, HTTP v1). The
// phone's token is kept with the account's other devices, sealed, and the same two switches decide what is sent.
//
// OFF UNTIL ITS KEYS ARE THERE (nothing is asked of the phone, and Settings says nothing of it):
//   iPhone   APNS_KEY_P8 (the push key's .p8 file), APNS_KEY_ID, APNS_TEAM_ID
//   Android  FCM_SERVICE_ACCOUNT (the Firebase project's service account, its whole JSON)
// How to make them: coder/mobile/README.md, "Notifications".
export const APP_TOPIC = "dev.gofarther.app";
export const APNS = "https://api.push.apple.com", APNS_SANDBOX = "https://api.sandbox.push.apple.com";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token", FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
/** Apple refuses a token made more often than every 20 minutes, or older than an hour; Google's lasts an hour. */
const KEEP_MS = 45 * 60_000;

const te = new TextEncoder();
const b64u = (bytes) => { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const part = (o) => b64u(te.encode(JSON.stringify(o)));
/** The bytes of a PEM key (a secret pasted with \n for its line ends is taken too). */
const pemBytes = (pem) => Uint8Array.from(atob(String(pem).replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
const trim = (v) => String(v || "").trim();

function account(env) {
  try { const a = JSON.parse(String(env.FCM_SERVICE_ACCOUNT || "")); return a && a.project_id && a.client_email && a.private_key ? a : null; } catch { return null; }
}
/** Which phones can be sent to: { ios, android }. */
export const nativeReady = (env) => ({ ios: !!(env && trim(env.APNS_KEY_P8) && trim(env.APNS_KEY_ID) && trim(env.APNS_TEAM_ID)), android: !!(env && account(env)) });

/** A phone's token, checked: { endpoint, native, token }. `endpoint` names it among the account's devices, as a browser's address does. */
export function cleanNative(s) {
  if (!s || typeof s !== "object" || typeof s.token !== "string") return null;
  const ok = s.native === "ios" ? /^[0-9a-fA-F]{64,200}$/ : s.native === "android" ? /^[\w:-]{60,400}$/ : null;
  return ok && ok.test(s.token) ? { endpoint: s.native + ":" + s.token, native: s.native, token: s.token } : null;
}

// ── THE SENDERS' OWN SIGN-INS, kept while they last (one Worker's memory; another makes its own) ──
const kept = new Map();
async function keep(name, now, make) {
  const had = kept.get(name);
  if (had && now - had.at < KEEP_MS && now >= had.at) return had.value;
  const value = await make();
  kept.set(name, { at: now, value });
  return value;
}
/** Apple's: a note signed with the push key (ES256). */
export async function apnsJwt(env, now = Date.now()) {
  const data = part({ alg: "ES256", kid: trim(env.APNS_KEY_ID) }) + "." + part({ iss: trim(env.APNS_TEAM_ID), iat: Math.floor(now / 1000) });
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(env.APNS_KEY_P8), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return data + "." + b64u(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(data)));
}
/** Google's: an access token, given for a note signed with the service account's key (RS256). */
async function fcmToken(acc, { fetchFn, now }) {
  const t = Math.floor(now / 1000);
  const data = part({ alg: "RS256", typ: "JWT" }) + "." + part({ iss: acc.client_email, scope: FCM_SCOPE, aud: GOOGLE_TOKEN, iat: t, exp: t + 3600 });
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(acc.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const assertion = data + "." + b64u(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, te.encode(data)));
  const r = await fetchFn(GOOGLE_TOKEN, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("google refused the service account (" + r.status + ")");
  return String(j.access_token);
}

async function toIphone(env, sub, data, { fetchFn, now }) {
  const jwt = await keep("apns:" + trim(env.APNS_KEY_ID), now, () => apnsJwt(env, now));
  const body = JSON.stringify({ aps: { alert: { title: data.title, body: data.body }, sound: "default", "thread-id": data.tag }, url: data.url });
  const send = (host) => fetchFn(host + "/3/device/" + sub.token, { method: "POST", signal: AbortSignal.timeout(10_000), body, headers: { authorization: "bearer " + jwt, "apns-topic": APP_TOPIC, "apns-push-type": "alert", "apns-priority": "10", "apns-expiration": String(Math.floor(now / 1000) + 86400), "apns-collapse-id": String(data.tag).slice(0, 64) } });
  let r = await send(APNS), why = "";
  const reason = async (x) => String((await x.json().catch(() => ({}))).reason || "");
  if (!r.ok) why = await reason(r);
  // (An app put on the phone from Xcode has a token of Apple's test service.)
  if (r.status === 400 && why === "BadDeviceToken") { r = await send(APNS_SANDBOX); why = r.ok ? "" : await reason(r); }
  if (r.status === 403) kept.delete("apns:" + trim(env.APNS_KEY_ID));
  return { ok: r.ok, gone: r.status === 410 || why === "BadDeviceToken" || why === "Unregistered", why };
}
async function toAndroid(env, sub, data, { fetchFn, now, urgent }) {
  const acc = account(env), name = "fcm:" + acc.client_email;
  const token = await keep(name, now, () => fcmToken(acc, { fetchFn, now }));
  const message = { token: sub.token, notification: { title: data.title, body: data.body }, data: { url: data.url }, android: { priority: urgent ? "HIGH" : "NORMAL", ttl: "86400s", notification: { tag: data.tag, channel_id: "jobs", sound: "default" } } };
  const r = await fetchFn("https://fcm.googleapis.com/v1/projects/" + encodeURIComponent(acc.project_id) + "/messages:send", { method: "POST", signal: AbortSignal.timeout(10_000), headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify({ message }) });
  if (r.ok) return { ok: true, gone: false, why: "" };
  if (r.status === 401) kept.delete(name);
  const j = await r.json().catch(() => ({}));
  const why = String((((j.error && j.error.details) || []).find((d) => d && d.errorCode) || {}).errorCode || (j.error && j.error.status) || "");
  return { ok: false, gone: why === "UNREGISTERED" || why === "SENDER_ID_MISMATCH", why };
}
/** One message to one phone: { ok, gone, why }. `gone`: that phone no longer has the app, or turned it off. */
export async function sendNative(env, sub, data, { fetchFn = fetch, now = Date.now(), urgent = false } = {}) {
  if (!nativeReady(env)[sub.native]) return { ok: false, gone: false, why: "off" };
  return (sub.native === "ios" ? toIphone : toAndroid)(env, sub, data, { fetchFn, now, urgent });
}

// ── ONE PHONE, ONE ACCOUNT: signing in on it as someone else moves its notifications to them ──
export const phoneKey = async (token) => "coder/push/" + b64u(await crypto.subtle.digest("SHA-256", te.encode(token))) + ".json";
