// A NEW GLOOPY'S FIRST WORDS (2026-12-24): written here from its name and its job, with no AI call. It says what it will do; and,
// where the job says so, asks for the person's email or calendar and when they want to hear from it. What was said is told to
// Gloopy with the person's first message (`note`), so it doesn't greet twice.

const line = (v, max) => [...String(v == null ? "" : v).replace(/[\p{Cc}\p{Cf}<>]+/gu, " ").replace(/\s+/g, " ").trim()].slice(0, max).join("");
/** The job's first word, when it is something one does: then "I'll …" reads right; anything else is quoted as the job. */
const DOES = new Set("add analyze answer arrange ask back be book brief build buy call check clean collect compare cook count create decide design draft edit explain file find fix follow gather get give go handle help hunt improve invoice keep learn list listen look make manage monitor order organise organize pay plan post practice prepare proofread publish read record remember remind reply report research review run save schedule search send share shop sort start study suggest summarise summarize take teach tell test track translate update warn watch write".split(" "));
/** The person's words turned round to Gloopy's: "read my email and tell me" becomes "read your email and tell you". */
const turned = (t) => t.replace(/\b(myself|my|mine|me|I'm|I’m|I am|I)\b/g, (w) => ({ myself: "yourself", my: "your", mine: "yours", me: "you", I: "you" })[w] || "you're").replace(/\bMy\b/g, "Your");
/** What it does, as one sentence, or "" with no job. */
export function jobSentence(job) {
  let t = line(job, 600).replace(/\s*\n\s*/g, " ");
  if (!t) return "";
  // (Its first sentence, cut at a word when it is very long.)
  const m = /^(.{12,}?[.!?])(?:\s|$)/.exec(t); if (m) t = m[1];
  if ([...t].length > 220) t = t.slice(0, 220).replace(/\s+\S*$/, "") + "…";
  t = t.replace(/[.!?]+$/, "");
  const first = /^([A-Za-z]+)\b/.exec(t);
  const said = first && DOES.has(first[1].toLowerCase()) ? "I'll " + first[1].toLowerCase() + turned(t.slice(first[1].length)) : "My job: " + turned(t);
  return said + (said.endsWith("…") ? "" : ".");
}
const NEEDS = [
  { what: "email", like: /\b(?:e-?mails?|inbox|gmail|outlook)\b/i, title: "To start, I need your email", text: "What I may do with it is up to you, in Permissions.", yes: "Connect Gmail", other: "Other email", say: "I use another email, not Gmail. Help me connect it." },
  { what: "calendar", like: /\b(?:calendar|meetings?|appointments?)\b/i, title: "To start, I need your calendar", text: "What I may do with it is up to you, in Permissions.", yes: "Connect Google Calendar", other: "Other calendar", say: "I use another calendar, not Google's. Help me connect it." },
];
const DAILY = /\b(?:every|each)\s+(?:day|morning|weekday)\b|\bdaily\b/i, HOUR = /\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\b\d{1,2}:\d{2}\b/i;
/**
 * The first messages of a new Gloopy: { events, note, last }. `person`: what to call them ("" for nobody); `has(what)`: whether
 * their email or calendar is connected already; `here`: it runs on their own computer, and says how it works there.
 */
export function hello({ name, job = "", person = "", has = () => false, now = Date.now(), here = false }) {
  const who = line(person, 40), does = jobSentence(job);
  const text = "Hi" + (who ? " " + who : "") + "! I'm " + line(name, 40) + " 👋 " + (does || "Tell me what you need, and I'll get on it.") + (here ? " I work on this computer, in my own folder, and I ask before I open anything else." : "");
  const need = NEEDS.find((n) => n.like.test(job) && !has(n.what)), when = DAILY.test(job) && !HOUR.test(job) ? "What time do you want to hear from me?" + (here ? " Keep this computer on and the app open for it." : "") : "";
  const events = [{ at: now, type: "text", text, hello: true },
    ...(need ? [{ at: now, type: "hello", kind: "connect", what: need.what, title: need.title, text: need.text, yes: need.yes, other: need.other, say: need.say }] : []),
    ...(when ? [{ at: now, type: "hello", kind: "pick", text: when, picks: ["7:00 AM", "8:00 AM", "9:00 AM"] }] : [])];
  const note = "(Note from Coder's app, not the owner: when you were made, the app greeted the owner for you with: “" + text + "”" + (need ? " It then asked them to connect their " + need.what + " (the button opens their connectors)." : "") + (when ? " It then asked: “" + when + "”; a message that is only a time answers that, so set your job up as a schedule for it." : "") + " Don't greet them again.)";
  return { events, note, last: need ? need.title : text };
}
