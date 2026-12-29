// THE SUGGESTED CONNECTORS CARD ONLY WHEN A CONNECTOR FITS (PS17, 2026-12-22; docs/tool-by-tool.md, section 16):
// src/coder-connector-fit.mjs on a table of real-sounding searches and messages, half of which show nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fitConnectors, FIT_MAX } from "../src/coder-connector-fit.mjs";
import { CATALOG } from "../src/coder-catalog.mjs";

const names = (r) => r.map((x) => x.name).join(", ");
// [the search, the person's message, the connectors listed]; `null` as the search: only the message counts.
const FITS = [
  ["gmail", "", "Zapier"],
  ["read email inbox", "what's in my inbox this morning?", "Zapier"],
  ["send email", "", "Zapier"],
  ["google calendar events", "", "Zapier"],
  ["calendar", "what's on my calendar tomorrow", "Zapier"],
  ["slack message", "", "Zapier"],
  ["google sheets", "", "Zapier"],
  ["hubspot contacts", "", "Zapier"],
  ["linear issues", "", "Linear"],
  ["linear", "", "Linear"],
  ["connect Linear", "", "Linear"],
  ["create linear issue", "", "Linear"],
  ["mcp__linear__create_issue", "", "Linear"],
  ["notion page", "", "Notion"],
  ["notion", "", "Notion"],
  ["search Notion", "", "Notion"],
  ["jira ticket", "", "Jira and Confluence"],
  ["confluence", "", "Jira and Confluence"],
  ["sentry errors", "", "Sentry"],
  ["stripe payments", "", "Stripe"],
  ["stripe connector", "", "Stripe"],
  ["supabase sql", "", "Supabase"],
  ["trello board cards", "", "Trello"],
  ["datadog logs", "", "Datadog"],
  ["webflow site", "", "Webflow"],
  ["vercel deployment", "", "Vercel"],
  ["monday.com items", "", "monday.com"],
  ["facebook ads campaigns", "", "Meta Ads (Pipeboard)"],
  ["posthog feature flags", "", "PostHog"],
  ["Make connector", "", "Make"],
  ["mailchimp campaigns", "", "Mailchimp"],
  ["linear and notion", "", "Linear, Notion"],
  ["jira and trello", "", "Jira and Confluence, Trello"],
  [null, "Check my email for the invoice from the plumber", "Zapier"],
  [null, "reply to the emails from Sarah", "Zapier"],
  [null, "Send an email to my landlord about the heating", "Zapier"],
  [null, "send an email to joe@example.com saying I'm late", "Zapier"],
  [null, "What meetings do I have on Thursday?", "Zapier"],
  [null, "ADD LUNCH WITH SAM TO MY CALENDAR", "Zapier"],
  [null, "post the release notes to Slack", "Zapier"],
  [null, "Create an issue in Linear for this bug", "Linear"],
  [null, "check my linear", "Linear"],
  [null, "create an issue in linear about the login problem", "Linear"],
  [null, "WHAT ARE MY LINEAR ISSUES", "Linear"],
  [null, "Save this summary to my Notion", "Notion"],
  [null, "Read the Jira ticket ENG-142 and do what it says", "Jira and Confluence"],
  [null, "how many campaigns went out through Mailchimp last week", "Mailchimp"],
  [null, "Look in Sentry and tell me the top crash", "Sentry"],
  [null, "Update the Airtable base with these prices", "Airtable"],
  [null, "Create an issue in Linear and tell the team in Slack", "Linear, Zapier"],
  // (A second batch, written after the rules.)
  [null, "Move ENG-55 to done in linear", "Linear"],
  [null, "Pull the numbers from our Stripe dashboard", "Stripe"],
  [null, "deploy this to vercel", "Vercel"],
  [null, "unsubscribe me from newsletters in my inbox", "Zapier"],
  [null, "schedule a meeting with Ana on Friday", "Zapier"],
  [null, "connect to supabase and list my tables", "Supabase"],
  [null, "copy this table into a google sheet", "Zapier"],
  [null, "summarize my meeting notes from granola", "Granola"],
  ["text to speech elevenlabs", "", "ElevenLabs"],
  ["neon postgres", "", "Neon"],
  ["postman collection", "", "Postman"],
];
const NOTHING = [
  ["zzqqxx vvkkjj", ""],
  ["read page", ""],
  ["file upload", "upload the photos to the page"],
  ["code review", ""],
  ["data table", ""],
  ["photos", "sort my photos by date"],
  ["image resize", "make the photos smaller"],
  ["database migration", "add a column to the users table"],
  ["pdf reader", "read this pdf and sum it up"],
  ["connector tools", ""],
  ["mcp", ""],
  ["linear gradient", "make the background a linear gradient"],
  ["linear regression", "fit a linear regression to the data"],
  ["socket connection", "why does the socket close"],
  ["close tab", ""],
  ["make directory", ""],
  ["port 3000", "start it on port 3000"],
  ["resend request", "resend the request when it fails"],
  ["neon colors", "use neon colors for the title"],
  ["email validation", "validate the email field"],
  ["email template", ""],
  ["calendar component", "add a calendar component to the bookings page"],
  ["schedule task", "remind me in an hour"],
  ["select:gmail", ""],
  ["monte carlo simulation", ""],
  ["audio transcribe", "turn this recording into text"],
  ["run tests", "Fix the Stripe webhook handler"],
  ["jest", "Write a function that posts to Slack"],
  ["eslint", "The sentry at the gate of the game should turn around"],
  ["css", "change the easing to linear"],
  ["css", "stripe the table rows"],
  ["video", "make a video of my screen"],
  ["translate", "translate the page to Spanish"],
  ["screenshot", "change my email in the footer to hi@example.com"],
  ["form", "my email is ana@example.com"],
  ["contact", "put my email address on the contact page"],
  ["svg", "add the Slack icon to the footer"],
  ["grep", "why does src/linear.ts import stripe-client.js?"],
  ["npm", "install `@supabase/supabase-js` and use it"],
  ["button", "Change the button text to Close"],
  ["build", "Build a website for my bakery with a page for orders"],
  ["merge", "read the emails from the database and count them"],
  ["wave animation", "make the hero wave"],
  ["glide carousel", ""],
  ["elastic easing", ""],
  ["bubble sort", "write bubble sort in python"],
  ["better stack trace", "give me a better stack trace"],
  ["make the page faster", ""],
  ["chart", "make a chart from the csv"],
  ["css", "design an inbox page like gmail"],
  ["css", "my calendar app crashes when I click a day"],
  ["css", "fix the calendar on the bookings page"],
  ["css", "add stripe checkout to the store"],
  ["css", "Set up payments with Stripe"],
  ["css", "add sentry to the app"],
  ["css", "why is my supabase query slow"],
  ["css", "in the Webflow theme change the font"],
  ["ls", "rename all the files in my photos folder"],
  ["sanity check", ""],
  ["framer motion", ""],
  ["hex color", ""],
  ["replicate model", ""],
  ["event listener", ""],
  ["keyboard shortcut", ""],
  ["consensus algorithm", ""],
  ["", ""],
];

test("CF1 the table: at least 60 rows, half of them nothing", () => {
  assert.ok(FITS.length >= 30 && NOTHING.length >= 30 && NOTHING.length + FITS.length >= 60 && NOTHING.length >= FITS.filter((r) => r[2]).length);
  const wrong = [];
  for (const [q, said, want] of [...FITS, ...NOTHING.map((r) => [...r, ""])]) { const got = names(fitConnectors({ query: q === null ? "" : q, request: said })); if (got !== want) wrong.push(JSON.stringify(q) + " / " + JSON.stringify(said) + ": " + (got || "nothing") + ", wanted " + (want || "nothing")); }
  assert.deepEqual(wrong, []);
});

test("CF2 what is connected is left out; one waiting for its sign-in or out of reach comes with its own id", () => {
  const url = (n) => CATALOG.find((k) => k.name === n).url;
  const linear = (o) => ({ id: "l", name: "Linear", url: url("Linear"), status: "ok", ...o });
  const f = (query, owned, have = []) => fitConnectors({ query, owned, have });
  assert.equal(names(f("linear issues", [linear()])), "");
  assert.equal(names(f("linear issues", [linear({ disabled: true })])), "", "turned off by the person");
  assert.equal(f("linear issues", [linear({ status: "auth" })])[0].id, "l");
  assert.equal(f("linear issues", [linear({ status: "error", name: "Work", url: url("Linear") + "/" })])[0].id, "l", "known by its address");
  assert.equal(names(f("linear issues", [], ["linear"])), "", "connected on this computer");
  assert.equal(names(f("jira ticket", [], ["Atlassian"])), "", "by its company");
  assert.equal(names(f("jira and trello", [{ id: "t", name: "Trello", url: url("Trello"), status: "ok" }])), "Jira and Confluence");
  // Gmail: Zapier's, unless Zapier or another way to the mail is connected.
  assert.deepEqual(f("gmail", [])[0].for, ["Gmail"]);
  assert.equal(names(f("gmail", [{ id: "z", name: "Zapier", url: url("Zapier"), status: "ok" }])), "");
  const own = { id: "g", name: "Work Gmail", url: "https://gmail.example.com/mcp" };
  assert.equal(names(f("read my email", [{ ...own, status: "ok" }])), "");
  assert.deepEqual(f("read my email", [{ ...own, status: "auth" }]).map((x) => x.id), ["g"]);
  assert.equal(names(f("gmail", [], ["gmail"])), "");
});

test("CF3 a few at most, best first: what was searched for before what the message names", () => {
  const all = fitConnectors({ query: "jira trello asana clickup airtable supabase" });
  assert.equal(all.length, FIT_MAX);
  assert.equal(names(all), "Jira and Confluence, Trello, ClickUp");
  assert.equal(names(fitConnectors({ query: "trello", request: "copy the Jira tickets over" })), "Trello, Jira and Confluence");
  for (const x of all) assert.ok(x.url.startsWith("https://") && !("score" in x));
});

test("CF4 odd and huge input: no error, and fast", () => {
  for (const x of [undefined, null, 5, {}, [], "z".repeat(100_000), "(.*[ + ++ \\", "📮 💌", "my ".repeat(20_000), "a/".repeat(30_000), "email ".repeat(20_000), "make a ".repeat(3000), "\n".repeat(50_000)]) {
    const t = Date.now();
    fitConnectors({ query: x, request: x });
    assert.ok(Date.now() - t < 1500, JSON.stringify(String(x).slice(0, 20)) + " took " + (Date.now() - t) + " ms");
  }
  assert.deepEqual(fitConnectors(), []);
  assert.equal(names(fitConnectors({ query: "gmail", owned: [null, {}, { name: "x" }] })), "Zapier");
});

test("CF5 every connector in the directory can be found by asking for its connector", () => {
  const lost = CATALOG.filter((k) => !fitConnectors({ query: k.name.replace(/\s*\(.*\)$/, "") + " connector" }).some((x) => x.name === k.name)).map((k) => k.name);
  assert.deepEqual(lost, []);
});
