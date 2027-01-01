// NO WAY TO THE AI AROUND THE METER (2026-12-25): every file of the Worker's that reaches the AI is on this list, and each one
// goes through src/plan-meter.mjs. A new file that calls the AI fails here until it is hooked in and named; so does one more call in a file
// already named, a new service with a key of its own, and a way of the agent's, the desktop app's or the host's that isn't the server's (2026-12-31).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
const SRC = new URL("../src/", import.meta.url), read = (f) => readFileSync(new URL(f, SRC), "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
const REACH = /api\.x\.ai|api\.grok\.com|\bCODER_ENDPOINT\b|api\.twilio\.com|recall\.ai\/|\bcoderSend\s*\(|\benv\.AI\b|fetchFn\)?\([^)]*XAI/;
/** file → how it is counted: by itself ("metered(" or "hold(" in it), by the `fetchFn` its caller hands it, or as a whole call or meeting (src/plan-lines.mjs). */
const HOOKED = {
  "coder-model-gate.mjs": "own", "coder-local.mjs": "own", "coder-review.mjs": "own", "coder-artifact-live.mjs": "own", "coder-voice.mjs": "own", "plan-voice.mjs": "own", "mate-judge.mjs": "own", "plan-meter.mjs": "own",
  "coder-summary.mjs": "routes", "gloopy-cardscan.mjs": "routes", "coder-voice-live.mjs": "routes",
  "gloopy-phone.mjs": "lines", "gloopy-meeting.mjs": "lines", "gloopy-media.mjs": "callers",
  "coder-page.mjs": "header", // (only the page's security header: with plans off a Mate's voice goes straight there; with plans on, PW-MV)
};
test("every file that reaches the AI is counted", () => {
  const found = readdirSync(SRC).filter((f) => f.endsWith(".mjs") && REACH.test(read(f)));
  assert.deepEqual(found.filter((f) => !HOOKED[f]), [], "a new way to the AI: wrap its fetch in metered(env, uid, …), then name it here");
  assert.equal((read("coder-page.mjs").match(/api\.x\.ai/g) || []).length, 1); assert.match(read("coder-page.mjs"), /connect-src .self. wss:\/\/api\.x\.ai/);
  for (const [f, how] of Object.entries(HOOKED)) if (how === "own" && f !== "plan-meter.mjs") assert.match(read(f), /\b(metered|hold)\(env, /, f);
});
test("only gloopy-lines.mjs makes calls and joins meetings, and it asks the plan first and counts them after", () => {
  const s = read("gloopy-lines.mjs"), of = (w) => s.indexOf(w);
  assert.ok(of("await lineStart(env, rec, ") > 0 && of("await lineStart(env, rec, ") < of("await placeCall(")); assert.match(s, /!r\.counted\) await lineOver\(L\.env, r, now\)/);
  assert.deepEqual(readdirSync(SRC).filter((f) => f.endsWith(".mjs") && !/^gloopy-(phone|meeting)\.mjs$/.test(f) && /\b(placeCall|sendGuest|openVoice)\(/.test(read(f))), ["gloopy-lines.mjs"]);
});
test("the routes hand on only the counted fetch, set right after the sign-in", () => {
  const s = read("coder-routes.mjs");
  const set = s.indexOf("fetchFn = metered(env, uid, "), uid = s.indexOf("const uid = user.id;");
  assert.ok(uid > 0 && set > uid && set < s.indexOf('parts[0] === "account" && parts[1] === "delete"'));
  for (const w of ["voiceSessionRoute", "voiceTtsRoute", "voiceSampleRoute"]) assert.match(s, new RegExp(w + "\\(request, env, bucket, uid, Date\\.now\\(\\), fetchFn\\)"), w);
  for (const m of s.matchAll(/\b(?:summarize|sideAnswer|scanCard)\(env, [^\n]*?\{ fetchFn/g)) assert.ok(m.index > set);
  assert.equal([...s.matchAll(/\b(?:summarize|sideAnswer|scanCard)\(env, /g)].length, 3);
});

test("pictures and videos are made only through the counted fetch", () => {
  const calls = readdirSync(SRC).filter((f) => f.endsWith(".mjs") && f !== "gloopy-media.mjs").flatMap((f) => read(f).split("\n").filter((l) => /\bmakeMedia\(/.test(l)));
  assert.equal(calls.length, 2); for (const l of calls) assert.match(l, /fetchFn: metered\(env, uid, \{ fetchFn: .*who: "media"/);
});
// (admin-door.mjs only says the plan's name to the admin: nothing there is allowed or refused by it.)
test("no feature depends on which plan somebody has: only the plan's own files and the team's seats and bill ask", () => {
  for (const f of readdirSync(SRC).filter((x) => x.endsWith(".mjs") && !x.startsWith("plan-") && !/^team-(?:config|ledger|routes|secure-routes)\.mjs$/.test(x) && x !== "coder-legal.mjs" && x !== "admin-door.mjs")) assert.doesNotMatch(read(f), /import \{[^}]*\b(planBy|monthOf|seatBy)\b[^}]*\} from "\.\/plan-config|\bsub\.plan\b/, f);
});

// ── WHAT COSTS MONEY NEEDS A KEY ── so every key the server has is named here, and every place that takes one that costs money is counted.
const ROOT = new URL("../", import.meta.url), OUT = /^(?:test|node_modules|dist|build|vendor)$/;
const walk = (d) => readdirSync(new URL(d, ROOT), { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? (OUT.test(x.name) ? [] : walk(d + x.name + "/")) : /\.(?:mjs|cjs|js)$/.test(x.name) ? [d + x.name] : []));
const code = (f) => readFileSync(new URL(f, ROOT), "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "").replace(/(^|\s)\/\/ .*$/gm, "$1").replace(/\/\*\*?[^\n]*?\*\//g, "");
const SERVER = () => [...walk("src/"), "worker.js", "entry.js"];
/** The settings a file takes from the Worker: env.NAME, env["NAME"], const { NAME } = env. */
const taken = (s) => [...s.matchAll(/\benv\d?\s*(?:\?\.|\.)\s*([A-Z][A-Z0-9_]*)\b|\benv\d?\s*(?:\?\.)?\[\s*["'`]([A-Z][A-Z0-9_]*)|\{([^{}=\n]{1,300})\}\s*=\s*(?:\w+\.)?env\b/g)].flatMap((m) => (m[1] || m[2] ? [m[1] || m[2]] : m[3].split(",").map((x) => x.split(":")[0].trim()).filter((x) => /^[A-Z]/.test(x))));
/** Keys of what is paid by use: file → how many times it takes the key. One more place: count it (src/plan-meter.mjs, or src/plan-lines.mjs for a call or a meeting), then change the number. */
const PAID = {
  XAI_API_KEY: { "coder-artifact-live": 1, "coder-local": 1, "coder-model-gate": 1, "coder-voice-live": 4, "gloopy-lines": 1, "gloopy-media": 2, "gloopy-voice": 1, "mate-judge": 1, "plan-voice": 1 },
  AI: { "coder-voice": 3 },
  TWILIO_AUTH_TOKEN: { "gloopy-lines": 1 }, RECALL_API_KEY: { "gloopy-lines": 1 },
  DUFFEL_KEY: { "gloopy-search": 2 }, // (a flight search has a fee, counted by onPlan; a hotel search has none)
};
/** Everything else the server is given: settings, and keys of what isn't paid by use (sign-in, storage, the payment account, notifications, the owner's own machine). */
const FREE = "ADMIN_EMAILS ALERTS_DB APNS_KEY_ID APNS_KEY_P8 APNS_TEAM_ID APP_ORIGIN ASSETS CALLS_ON CALLS_PER_DAY CALLS_PER_DAY_ALL CALLS_USERS CALL_COUNTRIES CALL_MAX_MINUTES CODER_BUCKET CODER_CLOUD_ON CODER_CLOUD_USERS CODER_FREE_USERS CODER_GITHUB_APP_ID CODER_GITHUB_APP_PRIVATE_KEY CODER_GITHUB_WEBHOOK_SECRET CODER_LOCAL_CALLS_DAY CODER_MAX_RUNNING CODER_MESSAGES CODER_NO_DAY_LIMIT CODER_ON CODER_PREVIEW_HOST CODER_PUBLIC_URL CODER_REMOTE_OFF CODER_TOKEN_KEY CODER_USERS CODER_VOICE_LIMITS DUFFEL_STAYS FCM_SERVICE_ACCOUNT FEEDBACK_EMAIL FEEDBACK_EMAIL_FROM FEEDBACK_EMAIL_TO GITHUB_APP_CLIENT_ID GITHUB_APP_CLIENT_SECRET GITHUB_APP_SLUG GLOOPY_HOST_SECRET GLOOPY_HOST_URL GLOOPY_LOCAL GLOOPY_ON GLOOPY_USERS LANDING_PLANS_ON LANDING_TEAMS_ON LINK_CLIENT_ID LINK_CLIENT_SECRET LINK_PUBLISHABLE_KEY MATE_VOICE MEETINGS_ON MEETINGS_PER_DAY MEETINGS_PER_DAY_ALL MEETINGS_USERS MEETING_MAX_MINUTES MICROSOFT_CLIENT_ID MICROSOFT_CLIENT_SECRET PLAN_ACCOUNT RECALL_REGION RECALL_WEBHOOK_SECRET SHOP_PAY_CLIENT_ID SHOP_PAY_CLIENT_SECRET SHOP_SEARCH SKILL_SUBMIT SUPABASE_ANON_KEY SUPABASE_SERVICE_KEY SUPABASE_URL TEAM TEAM_ROOM TWILIO_ACCOUNT_SID TWILIO_NUMBER".split(" ");
const short = (f) => f.replace(/^src\//, "").replace(/\.mjs$/, "");
/** What is wrong with these files ([name, code]); [] when all is counted. */
function uncounted(files) {
  const bad = [], got = {};
  for (const [f, s] of files) {
    for (const n of taken(s)) { if (PAID[n]) (got[n] ||= {})[short(f)] = (got[n][short(f)] || 0) + 1; else if (!FREE.includes(n)) bad.push(f + " takes " + n + ": does it cost money by use? Then count it and put it in PAID, else in FREE"); }
    // (A name made up while running can't be read here: these four look up the payment account's, the switches' and the wallets'.)
    const loose = [...s.matchAll(/\benv\d?\s*(?:\?\.)?\[\s*(?!["'`])/g)].length; if (loose > (["gloopy-wallets", "pay-form", "plan-config", "plan-stripe"].includes(short(f)) ? 1 : 0)) bad.push(f + " takes a setting by a name made up while running");
    // (Each question to the AI is sent by the counted fetch itself.)
    for (const l of s.split("\n")) if (/\(\s*CODER_ENDPOINT\b/.test(l) && !/metered\(env, [\w.]+, \{[^\n]*\}\)\(CODER_ENDPOINT/.test(l) && !(/await send\(CODER_ENDPOINT/.test(l) && /const send = metered\(env, uid, \{/.test(s))) bad.push(f + " sends a question that isn't counted: " + l.trim().slice(0, 100));
    if (/\bCODER_ENDPOINT\s+as\b|=\s*CODER_ENDPOINT\b/.test(s)) bad.push(f + " gives the AI's address another name");
  }
  for (const n of Object.keys(PAID)) for (const f of new Set([...Object.keys(PAID[n]), ...Object.keys(got[n] || {})])) { const a = (got[n] || {})[f] || 0, b = PAID[n][f] || 0; if (a !== b) bad.push(f + " takes " + n + " " + a + " times, not " + b + ": is the new one counted?"); }
  return bad;
}
test("every key of what is paid by use is taken only where it is counted, and a new key has to say whether it costs money", () => {
  const files = SERVER().map((f) => [f, code(f)]); assert.ok(files.length > 150); assert.deepEqual(uncounted(files), []);
});
test("that check sees a new way: one more question in a file that is counted, another name for the key, a new service, a key made up while running", () => {
  const files = SERVER().map((f) => [f, code(f)]), plus = (f, more) => uncounted(files.map(([n, s]) => [n, n === f ? s + "\n" + more : s])).length;
  assert.ok(plus("src/coder-artifact-live.mjs", 'await fetch(CODER_ENDPOINT, { headers: { authorization: "Bearer " + key } });'));
  assert.ok(plus("src/coder-artifact-live.mjs", "const again = env.XAI_API_KEY;")); assert.ok(plus("src/coder-local.mjs", "const there = CODER_ENDPOINT;"));
  assert.ok(plus("worker.js", "const { AI } = env;")); assert.ok(plus("worker.js", 'env["AI"].run("a", {});')); assert.ok(plus("worker.js", "env?.AI.run();"));
  assert.ok(plus("src/coder-email.mjs", "env.SOME_SERVICE_KEY;")); assert.ok(plus("src/coder-email.mjs", 'env["XAI_" + "API_KEY"];'));
  assert.ok(plus("src/coder-email.mjs", "env[name];")); assert.equal(plus("worker.js", "env.CODER_ON;"), 0);
});
test("the agent, the desktop app and the host reach the AI only through the server: no address or key of its own anywhere else", () => {
  // (coder-model.mjs asks the server with the job's pass; its own address is what the server's side of it sends to, and a trial on a developer's machine. The others only take the key out of what a command sees, or name the voice's line, which the server gives.)
  const KNOWN = { "container/coder-local.mjs": 2, "container/coder-model.mjs": 5, "container/local-mcp.mjs": 1, "desktop/envs.js": 1, "desktop/voice-logic.js": 1, "desktop/voice-overlay.js": 1, "host/trial-coder.mjs": 3, "host/trial.mjs": 4 };
  const got = {}, files = ["container/", "desktop/", "host/"].flatMap(walk); assert.ok(files.length > 200);
  for (const f of files) { const n = [...code(f).matchAll(/x\.ai\/|grok\.com\/v1|XAI_API_KEY|CODER_ENDPOINT|xai-client-secret|api\.(?:openai|anthropic|twilio|elevenlabs|duffel)\.com\/|recall\.ai\/|generativelanguage\.googleapis/g)].length; if (n) got[f] = n; }
  assert.deepEqual(got, KNOWN);
});
