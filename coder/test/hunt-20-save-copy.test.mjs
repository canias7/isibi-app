// "SAVE A COPY OF YOUR CHATS" IN THE PHONE APP (2026-12-26): the file reaches the phone, as every other file of a chat does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { shop, open, done, skip } from "./team-page-kit.mjs";
import { shell, IOS_UA } from "./fixtures/phone-shell.mjs";

test.after(done);
test("H20-10 a copy of a team's chats is saved in the phone app and in a browser, whole", skip, async () => {
  const s = await shop(); await s.agree("mia"); const LONG = "é✓ ".repeat(40000); await s.chat("mia", "chat-one", "Opening hours", [["When do we open?", "At nine. " + LONG]]);
  const a = await open(s.w, s.mia, { where: "phone", team: s.at.mia, at: "/team/you", before: (c) => c.addInitScript("Object.defineProperty(navigator, 'userAgent', { get: () => " + JSON.stringify(IOS_UA) + " });" + shell()) });
  await a.see("Save a copy of your chats"); await a.p.locator("button", { hasText: "Save a copy" }).click(); await a.see("Saved 1 chat.");
  await a.p.waitForFunction(() => window.__native.of("Share.share").length, null, { timeout: 8000 });
  const f = await a.p.evaluate(() => window.__native.of("Filesystem.writeFile")[0]); assert.match(f.path, /chats\.txt$/); const t = Buffer.from(f.data, "base64").toString("utf8"); assert.match(t, /Opening hours[\s\S]*When do we open\?/); assert.ok(t.includes(LONG.trim()), "nothing is cut");
  assert.deepEqual(a.errors, []); await a.ctx.close();
  const b = await open(s.w, s.mia, { team: s.at.mia, at: "/team/you" }); await b.see("Save a copy of your chats"); const [d] = await Promise.all([b.p.waitForEvent("download"), b.p.locator("button", { hasText: "Save a copy" }).click()]); assert.match(d.suggestedFilename(), /chats\.txt$/); await d.cancel(); await b.ctx.close();
});
