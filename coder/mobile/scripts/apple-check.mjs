// BEFORE THE IPHONE BUILD (owner, 2026-11-06: "let me just give you the api"):
// with the owner's App Store Connect API key (a GitHub secret, never shown),
// register the app's ID with Apple if it is not there yet, and check the app
// exists in App Store Connect, so the build stops at once with a plain message
// instead of failing at the end. Apple's API cannot create the app itself:
// that one step is the owner's, in App Store Connect.
//
//   KID, ISS          the key's ID and issuer ID
//   KEY_PATH          the key file (AuthKey_….p8), put there for this run only
//   BUNDLE_ID         dev.gofarther.app      APP_NAME   Go Farther
import { readFileSync, appendFileSync } from "node:fs";
import { createPrivateKey, sign } from "node:crypto";

const API = "https://api.appstoreconnect.apple.com/v1";

/** A short-lived token for Apple's API, signed with the key (ES256), 15 minutes. */
export function appleToken({ kid, iss, key, now = Date.now() }) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const t = Math.floor(now / 1000);
  const data = b64({ alg: "ES256", kid, typ: "JWT" }) + "." + b64({ iss, iat: t, exp: t + 900, aud: "appstoreconnect-v1" });
  const sig = sign("sha256", Buffer.from(data), { key: createPrivateKey(key), dsaEncoding: "ieee-p1363" }).toString("base64url");
  return data + "." + sig;
}

/**
 * Register the ID if needed; say whether the app exists; with `create`, try to
 * make the app in App Store Connect too (owner, 2026-11-06: "can't you do
 * that"). Returns { registered, appExists, created, createError }; with `push`,
 * also { push }: whether the ID may use notifications (2026-12-25).
 */
export async function appleCheck({ kid, iss, key, bundleId, appName, sku = "gofarther", locale = "en-US", create = false, push = false, parts = [], fetchFn = fetch, log = console.log }) {
  const token = appleToken({ kid, iss, key });
  const call = async (method, path, body) => {
    const r = await fetchFn(API + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const why = (j.errors && j.errors[0] && (j.errors[0].detail || j.errors[0].title)) || ("HTTP " + r.status);
      // A 403 for an action Apple's API never allows ("does not allow 'CREATE'") is not about the key's role.
      const hint = r.status === 401 ? " (check APPLE_API_KEY_ID, APPLE_API_ISSUER_ID and APPLE_API_KEY_P8)" : r.status === 403 && !/does not allow/i.test(why) ? " (the key needs the Admin or App Manager role)" : "";
      throw new Error("Apple said: " + why + hint);
    }
    return j;
  };
  const found = await call("GET", "/bundleIds?filter[identifier]=" + encodeURIComponent(bundleId) + "&limit=200");
  let registered = false;
  let bundle = (found.data || []).find((d) => d.attributes && d.attributes.identifier === bundleId);
  if (!bundle) {
    const made = await call("POST", "/bundleIds", { data: { type: "bundleIds", attributes: { identifier: bundleId, name: appName, platform: "IOS" } } });
    bundle = made.data; registered = true;
    log("Registered the app ID " + bundleId + " with Apple.");
  } else log("The app ID " + bundleId + " is already registered with Apple.");
  // (The app's own parts, such as its place in the Share sheet, each have an app ID too.)
  for (const [id, name] of parts) {
    const has = await call("GET", "/bundleIds?filter[identifier]=" + encodeURIComponent(id) + "&limit=200");
    if ((has.data || []).some((d) => d.attributes && d.attributes.identifier === id)) continue;
    await call("POST", "/bundleIds", { data: { type: "bundleIds", attributes: { identifier: id, name, platform: "IOS" } } });
    log("Registered the app ID " + id + " with Apple.");
  }
  const apps = await call("GET", "/apps?filter[bundleId]=" + encodeURIComponent(bundleId) + "&limit=1");
  let appExists = (apps.data || []).length > 0, created = false, createError = "";
  log(appExists ? "The app is in App Store Connect." : "The app is not in App Store Connect yet.");
  if (!appExists && create) {
    try {
      await call("POST", "/apps", { data: { type: "apps", attributes: { name: appName, sku, primaryLocale: locale, bundleId }, relationships: { bundleId: { data: { type: "bundleIds", id: bundle && bundle.id } } } } });
      appExists = true; created = true;
      log("Made the app " + appName + " in App Store Connect.");
    } catch (e) { createError = String(e.message || e); log("Apple did not let the key make the app: " + createError); }
  }
  if (!push) return { registered, appExists, created, createError };
  // NOTIFICATIONS (2026-12-25): switched on for the app ID. If Apple refuses, the app is still built, without them.
  let pushOn = false;
  try {
    const has = await call("GET", "/bundleIds/" + bundle.id + "/bundleIdCapabilities");
    pushOn = (has.data || []).some((c) => c.attributes && c.attributes.capabilityType === "PUSH_NOTIFICATIONS");
    if (!pushOn) {
      await call("POST", "/bundleIdCapabilities", { data: { type: "bundleIdCapabilities", attributes: { capabilityType: "PUSH_NOTIFICATIONS" }, relationships: { bundleId: { data: { type: "bundleIds", id: bundle.id } } } } });
      pushOn = true; log("Switched on notifications for the app ID.");
    } else log("Notifications are on for the app ID.");
  } catch (e) { log("::warning::Notifications could not be switched on for the app ID, so this build has none: " + String(e.message || e)); }
  return { registered, appExists, created, createError, push: pushOn };
}

/** The app's latest builds as Apple sees them: version, build number, processing state, upload time. */
export async function buildStatus({ kid, iss, key, bundleId, fetchFn = fetch, log = console.log }) {
  const token = appleToken({ kid, iss, key });
  const get = async (path) => {
    const r = await fetchFn(API + path, { headers: { authorization: "Bearer " + token } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error("Apple said: " + ((j.errors && j.errors[0] && (j.errors[0].detail || j.errors[0].title)) || "HTTP " + r.status));
    return j;
  };
  const apps = await get("/apps?filter[bundleId]=" + encodeURIComponent(bundleId) + "&limit=1");
  const app = (apps.data || [])[0];
  if (!app) { log("The app is not in App Store Connect."); return []; }
  const b = await get("/builds?filter[app]=" + encodeURIComponent(app.id) + "&sort=-uploadedDate&limit=5&fields[builds]=version,uploadedDate,processingState,expired");
  const rows = (b.data || []).map((x) => ({ build: x.attributes.version, state: x.attributes.processingState, uploaded: x.attributes.uploadedDate, expired: !!x.attributes.expired }));
  log("App " + (app.attributes && app.attributes.name ? app.attributes.name : app.id) + ": " + (rows.length ? rows.length + " recent build(s)" : "no builds yet"));
  for (const r of rows) log("  build " + r.build + ": " + r.state + (r.expired ? " (expired)" : "") + ", uploaded " + r.uploaded);
  // WHO GETS THEM (2026-12-27): a build reaches a tester's TestFlight only through a group that has it. Counts only: this log is public.
  try {
    const g = await get("/betaGroups?filter[app]=" + encodeURIComponent(app.id) + "&limit=50");
    for (const x of g.data || []) {
      const a = x.attributes || {}, has = await get("/betaGroups/" + x.id + "/builds?limit=5&fields[builds]=version");
      log("  " + (a.isInternalGroup ? "internal" : "external") + " group" + (a.isInternalGroup && a.hasAccessToAllBuilds ? ", gets every build" : "") + ": builds " + ((has.data || []).map((b) => b.attributes.version).join(", ") || "none"));
    }
    if (!(g.data || []).length) log("  no tester groups");
    // Whether a build may be tested: by the team's own people (internal), and by others (external: Apple's beta review first).
    for (const x of (b.data || []).slice(0, 3)) {
      if (!x.id) continue;
      const d = ((await get("/builds/" + x.id + "/buildBetaDetail")).data || {}).attributes || {}, t = (await get("/builds/" + x.id + "/individualTesters?limit=50")).data || [];
      log("  build " + x.attributes.version + ": internal " + d.internalBuildState + ", external " + d.externalBuildState + ", testers " + (t.map((y) => [y.attributes && y.attributes.inviteType, y.attributes && y.attributes.state].filter(Boolean).join(" ")).join("; ") || "none"));
    }
  } catch (e) { log("  The tester groups could not be read: " + String(e.message || e)); }
  return rows;
}

/**
 * THE NEWEST BUILD, FOR THE SAME TESTERS (2026-12-27): with no tester group, a build reaches only the people added to that very build, so a
 * new one showed to nobody. The testers of the builds before it are added to it; nobody new. `build`: the number to wait for, while Apple
 * looks it over. Says counts only, never who: this log is public.
 */
export async function shareNewest({ kid, iss, key, bundleId, build = "", fetchFn = fetch, log = console.log, wait = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 60 }) {
  const call = async (method, path, body) => {
    // (A token lasts 15 minutes, and the wait can be longer.)
    const r = await fetchFn(API + path, { method, headers: { authorization: "Bearer " + appleToken({ kid, iss, key }), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error("Apple said: " + ((j.errors && j.errors[0] && (j.errors[0].detail || j.errors[0].title)) || "HTTP " + r.status));
    return j;
  };
  const app = ((await call("GET", "/apps?filter[bundleId]=" + encodeURIComponent(bundleId) + "&limit=1")).data || [])[0];
  if (!app) throw new Error("The app is not in App Store Connect.");
  let list = [], at = null;
  for (let i = 0; i < tries; i++) {
    list = (await call("GET", "/builds?filter[app]=" + encodeURIComponent(app.id) + "&sort=-uploadedDate&limit=10&fields[builds]=version,processingState,expired")).data || [];
    at = build ? list.find((x) => x.attributes.version === String(build)) : list[0];
    if (at && at.attributes.processingState !== "PROCESSING") break;
    if (i < tries - 1) await wait(30_000);
  }
  if (!at || at.attributes.processingState !== "VALID") throw new Error("Build " + (build || "") + " is " + (at ? at.attributes.processingState : "not there") + ".");
  const testers = async (id) => ((await call("GET", "/builds/" + id + "/individualTesters?limit=200&fields[betaTesters]=state")).data || []).map((t) => t.id);
  const have = await testers(at.id), before = new Set();
  for (const b of list) if (b !== at) for (const t of await testers(b.id)) before.add(t);
  const add = [...before].filter((t) => !have.includes(t));
  if (add.length) await call("POST", "/builds/" + at.id + "/relationships/individualTesters", { data: add.map((id) => ({ type: "betaTesters", id })) });
  log("Build " + at.attributes.version + ": " + (have.length + add.length) + " tester(s), " + add.length + " added now.");
  return { build: at.attributes.version, testers: have.length + add.length, added: add.length };
}

/**
 * THE TEAM'S OWN TESTERS GET EVERY BUILD AT ONCE (2026-12-27): someone invited by email alone is an outside tester, for whom Apple reviews a
 * build first, so a new one stays hidden. An internal group that gets every build, made once, holds the testers already there who are also
 * people of the App Store Connect team. Nobody else is added, and nobody new is invited. Counts only: this log is public.
 */
export async function teamGroup({ kid, iss, key, bundleId, name = "Team", fetchFn = fetch, log = console.log }) {
  const token = appleToken({ kid, iss, key });
  const call = async (method, path, body) => {
    const r = await fetchFn(API + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error("Apple said: " + ((j.errors && j.errors[0] && (j.errors[0].detail || j.errors[0].title)) || "HTTP " + r.status));
    return j;
  };
  const app = ((await call("GET", "/apps?filter[bundleId]=" + encodeURIComponent(bundleId) + "&limit=1")).data || [])[0];
  if (!app) throw new Error("The app is not in App Store Connect.");
  const low = (x) => String(x || "").trim().toLowerCase();
  const users = new Set(((await call("GET", "/users?limit=200&fields[users]=username")).data || []).map((u) => low(u.attributes && u.attributes.username)).filter(Boolean));
  const mine = ((await call("GET", "/betaTesters?filter[apps]=" + encodeURIComponent(app.id) + "&limit=200&fields[betaTesters]=email")).data || []).filter((t) => users.has(low(t.attributes && t.attributes.email)));
  if (!mine.length) { log("None of the testers is on the App Store Connect team."); return { made: false, added: 0 }; }
  let g = ((await call("GET", "/betaGroups?filter[app]=" + encodeURIComponent(app.id) + "&limit=50")).data || []).find((x) => x.attributes && x.attributes.isInternalGroup && x.attributes.hasAccessToAllBuilds), made = false;
  if (!g) { g = (await call("POST", "/betaGroups", { data: { type: "betaGroups", attributes: { name, isInternalGroup: true, hasAccessToAllBuilds: true }, relationships: { app: { data: { type: "apps", id: app.id } } } } })).data; made = true; }
  const have = new Set(((await call("GET", "/betaGroups/" + g.id + "/betaTesters?limit=200&fields[betaTesters]=state")).data || []).map((t) => t.id)), add = mine.filter((t) => !have.has(t.id));
  if (add.length) await call("POST", "/betaGroups/" + g.id + "/relationships/betaTesters", { data: add.map((t) => ({ type: "betaTesters", id: t.id })) });
  log((made ? "Made the team's own group. " : "") + "It has " + (have.size + add.length) + " tester(s), " + add.length + " added now.");
  return { made, added: add.length };
}

if (import.meta.url === "file://" + process.argv[1]) {
  const { KID, ISS, KEY_PATH, BUNDLE_ID = "dev.gofarther.app", APP_NAME = "Go Farther" } = process.env;
  if (process.env.STATUS === "1") {
    buildStatus({ kid: KID, iss: ISS, key: readFileSync(KEY_PATH, "utf8"), bundleId: BUNDLE_ID }).catch((e) => { console.log("::error::" + String(e.message || e)); process.exit(1); });
  } else if (process.env.SHARE === "1") {
    const at = { kid: KID, iss: ISS, key: readFileSync(KEY_PATH, "utf8"), bundleId: BUNDLE_ID };
    await teamGroup(at).catch((e) => console.log("::warning::The team's own tester group: " + String(e.message || e)));
    shareNewest({ kid: KID, iss: ISS, key: readFileSync(KEY_PATH, "utf8"), bundleId: BUNDLE_ID, build: process.env.BUILD || "" }).catch((e) => { console.log("::error::The build is with Apple, but couldn't be given to its testers: " + String(e.message || e)); process.exit(1); });
  } else appleCheck({ kid: KID, iss: ISS, key: readFileSync(KEY_PATH, "utf8"), bundleId: BUNDLE_ID, appName: APP_NAME, create: process.env.CREATE_APP === "1", push: process.env.PUSH === "1", parts: [[BUNDLE_ID + ".share", APP_NAME + " Share"]] })
    .then(({ appExists, createError, push }) => {
      // (Read by the build step: only a build whose app ID may use notifications asks for them, so signing never fails over it.)
      if (push && process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, "GF_ENTITLEMENTS=App/App.entitlements\n");
      if (!appExists) {
        console.log("::error::" + (createError ? "Apple did not let the key make the app (" + createError + "). " : "") + "Create the app in App Store Connect first: https://appstoreconnect.apple.com/apps → + → New App → iOS, name " + APP_NAME + ", Bundle ID " + BUNDLE_ID + ", any SKU (e.g. gofarther). Then press the button again.");
        process.exit(1);
      }
    })
    .catch((e) => { console.log("::error::" + String(e.message || e)); process.exit(1); });
}
