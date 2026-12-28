// A TRIAL RUN OF THE PHONE APP (2026-12-28). On GitHub's machines, from build-mobile.yml with "trial" chosen, the app being installed already (android.sh, iphone.sh):
//   node trial/run.mjs android            node trial/run.mjs iphone --udid=<simulator>
// Here, in Chromium at a phone's size:    node trial/run.mjs browser [--phone=iphone|android] [--look=light|dark] [--only=step,step]
// Pictures, the video and the report go to --out (default: trial-results in the temporary folder). It ends with 1 when a step failed.
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { appendFileSync, mkdirSync } from "node:fs";
import { serve, PORT } from "./server.mjs";
import { walk, report } from "./walk.mjs";
import { android, iphone, browser } from "./phones.mjs";
const [which = "", ...rest] = process.argv.slice(2), o = Object.fromEntries(rest.map((a) => /^--([a-z]+)=(.*)$/.exec(a)).filter(Boolean).map((m) => [m[1], m[2]]));
const out = path.resolve(o.out || path.join(tmpdir(), "trial-results")), list = (s) => (s ? s.split(",") : null); mkdirSync(out, { recursive: true });
if (!["android", "iphone", "browser"].includes(which)) { console.log("android, iphone or browser?"); process.exit(2); }
const x = await serve({ port: which === "browser" ? 0 : PORT }); let failed = 0;
const one = async (phone) => {
  if (phone.film) phone.film(); let r;
  try { r = await walk(phone, x, { out, looks: list(o.look) || ["light", "dark"], only: list(o.only) }); } finally { if (phone.cut) await phone.cut().catch((e) => console.log("The video could not be kept: " + e.message)); await phone.close(); }
  failed += r.failed.length; if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report(r)); for (const s of r.failed) console.log((process.env.GITHUB_ACTIONS ? "::error::" : "") + phone.name + ", " + s.look + ", " + s.name + ": " + s.error.replace(/\n/g, " "));
  console.log(phone.name + ": " + r.steps.length + " steps, " + r.failed.length + " failed. " + out);
};
try {
  if (which === "browser") {
    const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean); if (!pw) throw new Error("playwright is not on this machine");
    if (o.phone !== "android") await one(await browser(pw, { port: x.port })); if (o.phone !== "iphone") await one(await browser(pw, { port: x.port, kind: "android", width: 360, height: 800, top: 24, bottom: 24, keyboard: 290 }));
  } else await one(await (which === "android" ? android({ out }) : iphone({ out, udid: o.udid })));
} catch (e) { failed++; console.log((process.env.GITHUB_ACTIONS ? "::error::" : "") + "The run stopped: " + String((e && e.stack) || e)); }
if (x.errors.length) console.log("The page's errors:\n" + [...new Set(x.errors)].join("\n"));
x.stop(); process.exit(failed ? 1 : 0);
