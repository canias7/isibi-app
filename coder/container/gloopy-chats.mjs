// SEVERAL GLOOPYS (2026-12-24): an account has several, like contacts one texts with. Each is one chat's record: a name, a
// look, a job, one long conversation, cards and a memory of its own. They share the account's one computer: one work folder,
// one browser with its sign-ins, the Vault, the app connections, and the notes about the person.
//
// ONE AT A TIME: the browser has one screen and the work folder is shared, so one chat works at a time; a message sent in
// another waits its turn and goes out by itself, in the order asked. (The reference gives each of its agents a screen, and
// one task at a time on each screen.)

/** The first Gloopy, there from the start; also the name of what the chats share (the work folder, the memory). */
export const GLOOPY_ID = "gloopy-main";
/** (Coder's own chats end in 8 letters and digits, so none ever looks like one.) */
export const GLOOPY_CHAT_ID = /^gloopy-(?:main|chat-[0-9a-f]{12})$/;
export const newGloopyChatId = () => "gloopy-chat-" + crypto.randomUUID().replace(/-/g, "").slice(-12);
/** Where a chat's files and memory are: Gloopy's chats share one place. */
export const placeOf = (project) => (GLOOPY_CHAT_ID.test(String(project)) ? GLOOPY_ID : project);
/** The file, beside the shared notes, that holds the working Gloopy's own memory during its job (each job writes its own). */
export const OWN_MEMORY_FILE = "MINE.md";
const line = (v) => (typeof v === "string" ? v.replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim() : "");
export const NAME_MAX = 40, JOB_MAX = 2000;
/** Its face: two short words the page draws by (which shapes and colours there are is the page's to say). */
export const DEFAULT_LOOK = Object.freeze({ shape: "drip", color: "blue" });
/** The first one's. (Every Gloopy is drawn black, 2026-12-24: the colour kept here is not shown.) */
export const MAIN_LOOK = Object.freeze({ shape: "drip", color: "yellow" });
/** The critters the page offers (public/gloopy.js). */
export const SHAPES = Object.freeze(["drip", "cat", "dog", "bunny", "bear", "fox", "mouse", "pig", "frog", "owl", "penguin", "chick", "bat", "fish", "whale", "octopus", "crab", "turtle", "snail", "robot", "alien", "ufo", "star", "cloud", "mushroom", "cactus", "pumpkin", "snowman", "mug", "computer"]);
/** The critter for one made without a word on it: not the first one's, and another than the one made before it. */
export const nextShape = (made) => SHAPES[1 + (Math.max(0, Number(made) || 0) % (SHAPES.length - 1))];
/** The last thing said, for the list: one plain line. */
export const lastLine = (t) => { const s = [...line(String(t == null ? "" : t).slice(0, 2000).replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, "").replace(/[*_`~|]+/g, ""))]; return s.length > 120 ? s.slice(0, 119).join("").trimEnd() + "…" : s.join(""); };
export const cleanLook = (v, was = DEFAULT_LOOK) => {
  const o = v && typeof v === "object" ? v : {}, old = was && typeof was === "object" ? was : DEFAULT_LOOK;
  return { shape: typeof o.shape === "string" && /^[a-z][a-z0-9-]{0,23}$/.test(o.shape) ? o.shape : old.shape || DEFAULT_LOOK.shape, color: typeof o.color === "string" && /^(?:#[0-9a-f]{6}|[a-z][a-z0-9-]{0,23})$/.test(o.color) ? o.color : old.color || DEFAULT_LOOK.color };
};
/** What the person set of a Gloopy, checked: { set } with only what was given, or { error }. */
export function gloopyFields(b, was = null) {
  const set = {};
  if (b.name !== undefined) { const n = line(b.name); if (!n || [...n].length > NAME_MAX) return { error: "A name is 1 to " + NAME_MAX + " characters." }; set.name = n; set.title = n; }
  if (b.job !== undefined) { if (typeof b.job !== "string" || b.job.trim().length > JOB_MAX) return { error: "A job is up to " + JOB_MAX + " characters." }; set.job = b.job.trim(); }
  if (b.look !== undefined) {
    const l = b.look, ok = l && typeof l === "object" && ["shape", "color"].some((k) => l[k] !== undefined) && ["shape", "color"].every((k) => l[k] === undefined || cleanLook({ [k]: l[k] }, { shape: "", color: "" })[k] === l[k]);
    if (!ok) return { error: "Give look: a shape and a color, each one short word (a color may be #rrggbb)." };
    set.look = cleanLook(l, was && was.look);
  }
  return { set };
}
/** What a card says when the browser it was about has been used by another chat since. */
export const BROWSER_MOVED = "Another Gloopy used the browser after this card, so its page is not open any more";
