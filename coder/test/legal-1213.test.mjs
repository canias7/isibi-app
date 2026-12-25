// THE PRIVACY POLICY AND TERMS (2026-12-13): src/coder-legal.mjs, routed in worker.js, linked from the sign-in card.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

const call = (path, init) => worker.fetch(new Request("https://gofarther.dev" + path, init), { CODER_ON: "on" }, { waitUntil() {} });

for (const [path, title, sections] of [
  ["/privacy", "Privacy Policy", ["Signing in", "What we store", "Chats on your computer", "Cloud chats", "Connectors", "Feedback reports", "The AI model", "Mate's phone calls and meetings", "GitHub", "The phone app", "What we don't do", "Deleting your account"]],
  ["/terms", "Terms of Service", ["Access", "Use at your own risk", "Your code and your changes", "Changes to the service", "No warranty"]],
]) {
  test(`${path} is public HTML with its sections`, async () => {
    const res = await call(path);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/html/);
    const html = await res.text();
    assert.match(html, new RegExp(`<h1>${title}</h1>`));
    for (const s of sections) assert.ok(html.includes(`<h2>${s.replace("'", "'")}</h2>`), s);
    assert.ok(html.includes("Last updated: " + (path === "/privacy" ? "2026-12-25" : "2026-12-24")));
    assert.match(html, /Contact: see the support email on gofarther\.dev/);
    assert.match(html, /href="https:\/\/gofarther\.dev\/"/);
    assert.doesNotMatch(html, /<script|Claude|Anthropic|@[a-z0-9-]+\.[a-z]/i);
  });
}

test("privacy names the facts", async () => {
  const html = await (await call("/privacy")).text();
  for (const s of ["encrypted backup copies of that computer", "a file you delete can stay in older copies until newer ones take their place", "are deleted too, with every copy of them", "a copy on a backup disk that isn't connected at that moment is deleted once it is"]) assert.ok(html.includes(s), s);
  for (const s of ["microphone the first time you use voice typing or talk with Mate", "Apple's or Google's notification service", "Supabase", "Google, Apple or GitHub", "name, email address and profile picture", "Cloudflare R2", "kept only on your own computer, in plain files", "It has no title and none of what was said", "parts of the files read or changed", "pass through our server", "history is stored with your account", "never put on the computer the chat runs on", "turned on account by account", "technically able to open it", "Keep chats for", "A private chat", "a third-party AI model provider", "only if you choose to connect it", "do not sell", "ads"]) assert.ok(html.includes(s), s);
});

test("what happens to a feedback report: the Privacy page and the guide say the same", async () => {
  const privacy = await (await call("/privacy")).text(), guide = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8");
  const part = /<section id="feedback">[\s\S]*?<\/section>/.exec(guide)[0];
  for (const html of [privacy, part]) for (const s of ["only when you press", "account id", "app version", "conversation if you", "may also get the report by email, without the conversation"]) assert.ok(html.includes(s), s);
  assert.doesNotMatch(part, /@/);
});

test("terms say as-is and invited accounts", async () => {
  const html = await (await call("/terms")).text();
  for (const s of ['"as is"', "invited accounts", "responsible for the code changes", "change or end"]) assert.ok(html.includes(s), s);
});

test("HEAD works, POST is refused", async () => {
  assert.equal((await call("/terms", { method: "HEAD" })).status, 200);
  assert.equal((await call("/privacy", { method: "POST" })).status, 405);
});

test("the sign-in card links to both", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const legal = /<p class="gf-small gf-legal"[^>]*>([\s\S]*?)<\/p>/.exec(html)[1]; // (its id since 2026-12-19: two-factor hides it)
  assert.match(legal, /href="\/terms"/);
  assert.match(legal, /href="\/privacy"/);
});
