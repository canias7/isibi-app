// What Mate writes on the person's phone: letters that are joined stay joined, and words over a limit are said, never cut short.
import { test } from "node:test";
import assert from "node:assert/strict";
import { phoneAsk, cleanAnswer } from "../container/gloopy-phonetools.mjs";

test("a joined emoji and Persian or Hindi words reach the phone as they were written, and come back so", () => {
  const family = "👨‍👩‍👧 dinner", fa = "می‌خواهم", hi = "क्‍ष";
  for (const title of [family, fa, hi]) {
    assert.equal(phoneAsk("phone_calendar", { op: "add", title, start: "2026-12-28T19:00" }).args.title, title);
    assert.equal(cleanAnswer("reminders.see", { items: [{ id: "1", title }] }).items[0].title, title);
  }
  assert.equal(phoneAsk("phone_contacts", { name: "An\u202ena\u200b Lee" }).args.name, "An na Lee");
});

test("each piece of text: its most goes whole, one more is refused and says which", () => {
  const start = "2026-12-28T19:00", rows = [
    ["phone_calendar", { op: "add", start, title: "t" }, { title: 200, place: 300, notes: 4000, calendar: 100 }], ["phone_calendar", { op: "see" }, { query: 100 }], ["phone_calendar", { op: "delete" }, { id: 300 }],
    ["phone_contacts", {}, { name: 100 }], ["phone_contacts", { op: "add", name: "t" }, { name: 200, company: 100 }], ["phone_contacts", { op: "change", id: "i", who: "w", phone_was: "1", email_was: "a", remove: true }, { id: 300, who: 200, name: 200, company: 100, phone_was: 200, email_was: 200 }], ["phone_contacts", { op: "delete", id: "i", who: "w" }, { id: 300, who: 200 }], ["phone_reminders", { op: "add", title: "t" }, { title: 300, notes: 4000, list: 100 }], ["phone_alarm", { op: "timer", minutes: 5 }, { label: 80 }],
    ["phone_location", {}, { why: 120 }], ["phone_photo", {}, { why: 160 }], ["phone_open", { op: "map" }, { place: 300 }], ["phone_open", { op: "message", to: "+14155550132" }, { text: 1600 }],
  ];
  for (const [tool, base, most] of rows) for (const [k, n] of Object.entries(most)) {
    const at = phoneAsk(tool, { ...base, [k]: "x".repeat(n) });
    assert.equal(at.error, undefined, tool + " " + k); assert.equal(at.args[k].length, n);
    assert.match(phoneAsk(tool, { ...base, [k]: "x".repeat(n + 1) }).error || "", new RegExp("^" + k + " is over "), tool + " " + k);
  }
});
