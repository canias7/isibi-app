// NO WAY TO THE AI AROUND THE METER (2026-12-25): every file of the Worker's that reaches the AI is on this list, and each one
// goes through src/plan-meter.mjs. A new file that calls the AI fails here until it is hooked in and named.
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
