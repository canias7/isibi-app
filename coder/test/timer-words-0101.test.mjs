// A TIMED PROMPT SAYS THE SAME ON THIS COMPUTER AS IN THE CLOUD (2027-01-01; public/coder.js lcWords, container/coder-schedule.mjs cronWords): a /loop every two
// hours, or "weekdays at 9", read "cron “0 */2 * * *”" over a local chat's box and on the Schedule page, and in words in a cloud chat. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cronWords } from "../container/coder-schedule.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), cut = (from) => { const i = PAGE.indexOf(from); assert.ok(i > 0); return PAGE.slice(i, PAGE.indexOf("\n", i)); };
const P = new Function(cut("  const lcClock = ") + cut("  const lcWords = ") + cut("  const lcWordsShown = ") + "return { lcWords, lcWordsShown };")();
const words = (cron) => P.lcWords({ cron });

test("TW1 every common repeat in the same words as the cloud's, the rest as the same bare cron", () => {
  assert.equal(words("7 */2 * * *"), "every 2 hours at :07"); assert.equal(words("30 9 * * 1-5"), "every weekday at 09:30"); assert.equal(words("0 9 * * 7"), "every Sunday at 09:00"); assert.equal(words("0 9 1 * *"), "every month on day 1 at 09:00");
  assert.match(P.lcWordsShown({ cron: "30 9 * * 1-5" }), /^every weekday at 9:30\sAM$/);
  const f = [["*", "*/1", "*/5", "*/7", "*/45", "*/90", "0", "7", "5,35"], ["*", "*/1", "*/2", "*/5", "*/12", "*/24", "9", "9-17", "0"], ["*", "1", "31", "1,15", "*/2"], ["*", "1", "12", "1-3"], ["*", "0", "3", "7", "1-5", "0,6"]];
  let n = 0; for (const a of f[0]) for (const b of f[1]) for (const c of f[2]) for (const d of f[3]) for (const e of f[4]) { const x = [a, b, c, d, e].join(" "); n++; const cloud = cronWords(x).replace(/ \(?UTC\)?$/, ""), here = words(x); assert.ok(here === cloud || (/^cron/.test(here) && /^cron/.test(cloud)), x + ": " + here + " / " + cloud); }
  assert.ok(n > 9000);
});
