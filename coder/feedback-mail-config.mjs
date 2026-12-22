// THE FEEDBACK EMAIL'S BINDING, ADDED AT A LIVE DEPLOY ONLY WHEN IT IS SET UP (2026-12-22; src/coder-feedback-mail.mjs). With the two
// GitHub secrets FEEDBACK_EMAIL_TO and FEEDBACK_EMAIL_FROM there, `node feedback-mail-config.mjs` writes wrangler.live.json: wrangler.jsonc
// with Cloudflare's send_email binding. Without them, or with one that is not an address, it writes nothing and says so, and the
// deploy goes on as before. It never fails a deploy and never prints an address. The test copies are made from wrangler.jsonc alone
// (test-copy.mjs), so they have no binding and send nothing.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { stripJsonc } from "./test-copy.mjs";
import { mailAddress } from "./src/coder-feedback-mail.mjs";

export const BINDING = "FEEDBACK_EMAIL";
/** The live settings with the binding, or null when it is not set up. The addresses are not in it: the Worker has them as secrets. */
export function mailConfig(live, env) {
  if (!mailAddress(env && env.FEEDBACK_EMAIL_TO) || !mailAddress(env && env.FEEDBACK_EMAIL_FROM)) return null;
  return { ...live, send_email: [{ name: BINDING }] };
}
/** What the deploy's log says when it is not set up: names only. */
export function whyNot(env) {
  const names = ["FEEDBACK_EMAIL_TO", "FEEDBACK_EMAIL_FROM"], missing = names.filter((n) => !String((env && env[n]) || "").trim());
  if (missing.length === 2) return "Feedback emails are not set up (no FEEDBACK_EMAIL_TO and FEEDBACK_EMAIL_FROM). Reports are kept as before.";
  const bad = names.filter((n) => !missing.includes(n) && !mailAddress(env[n]));
  return "::warning::Feedback emails are off: " + [...missing.map((n) => n + " is missing"), ...bad.map((n) => n + " is not one plain email address")].join("; ") + ". Reports are kept as before.";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const here = dirname(fileURLToPath(import.meta.url)), out = join(here, "wrangler.live.json");
  try {
    rmSync(out, { force: true });
    const c = mailConfig(JSON.parse(stripJsonc(readFileSync(join(here, "wrangler.jsonc"), "utf8"))), process.env);
    if (c) { writeFileSync(out, JSON.stringify(c, null, 2) + "\n"); console.log("wrangler.live.json: the live settings with the feedback email's binding."); }
    else console.log(whyNot(process.env));
  } catch { console.log("::warning::Feedback emails are off: their settings could not be made. Reports are kept as before."); }
}
