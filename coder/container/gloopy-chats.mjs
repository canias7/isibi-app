// SEVERAL GLOOPYS (2026-12-24): an account has several, like contacts one texts with. Each is one chat's record: a name, a
// look, a job, one long conversation, cards and a memory of its own. They share the account's one computer: one work folder,
// one browser with its sign-ins, the Vault, the app connections, and the notes about the person.
//
// ONE AT A TIME: the browser has one screen and the work folder is shared, so one chat works at a time; a message sent in
// another waits its turn and goes out by itself, in the order asked. (The reference gives each of its agents a screen, and
// one task at a time on each screen.)

import { visible } from "./mate-core.mjs";

/** The first Gloopy, there from the start; also the name of what the chats share (the work folder, the memory). */
export const GLOOPY_ID = "gloopy-main";
/** (Coder's own chats end in 8 letters and digits, so none ever looks like one.) */
export const GLOOPY_CHAT_ID = /^gloopy-(?:main|chat-[0-9a-f]{12})$/;
export const newGloopyChatId = () => "gloopy-chat-" + crypto.randomUUID().replace(/-/g, "").slice(-12);
/** Where a chat's files and memory are: Gloopy's chats share one place. */
export const placeOf = (project) => (GLOOPY_CHAT_ID.test(String(project)) ? GLOOPY_ID : project);
/** The file, beside the shared notes, that holds the working Gloopy's own memory during its job (each job writes its own). */
export const OWN_MEMORY_FILE = "MINE.md";
const line = (v) => (typeof v === "string" ? visible(v, " ").replace(/\s+/g, " ").trim() : "");
/** How many an account can have in the cloud. */
export const GLOOPY_CHATS_MAX = 50;
export const NAME_MAX = 40, JOB_MAX = 2000;
/** Its face: two short words the page draws by (which shapes and colours there are is the page's to say). */
export const DEFAULT_LOOK = Object.freeze({ shape: "drip", color: "blue" });
/** The first one's. (A plain colour here is one nobody picked, and is drawn black: TINTS.) */
export const MAIN_LOOK = Object.freeze({ shape: "drip", color: "yellow" });
/** The critters the page offers (public/gloopy.js). */
export const SHAPES = Object.freeze(["drip", "cat", "dog", "bunny", "bear", "fox", "mouse", "pig", "frog", "owl", "penguin", "chick", "bat", "fish", "whale", "octopus", "crab", "turtle", "snail", "robot", "alien", "ufo", "star", "cloud", "mushroom", "cactus", "pumpkin", "snowman", "mug", "computer"]);
/** The colours a person can pick for one, kept as `color: "pick-pink"` beside its shape (2026-12-26). Any other colour is one nobody picked: black. */
export const TINTS = Object.freeze(["black", "pink", "blue", "teal", "green", "gold", "orange", "purple"]);
export const tintOf = (look) => { const c = look && typeof look.color === "string" && look.color.startsWith("pick-") ? look.color.slice(5) : ""; return TINTS.includes(c) ? c : "black"; };
const colorOk = (c) => typeof c === "string" && /^(?:#[0-9a-f]{6}|[a-z][a-z0-9-]{0,23})$/.test(c) && (!c.startsWith("pick-") || TINTS.includes(c.slice(5)));
/** The critter for one made without a word on it: not the first one's, and another than the one made before it. */
export const nextShape = (made) => SHAPES[1 + (Math.max(0, Number(made) || 0) % (SHAPES.length - 1))];
/** The last thing said, for the list: one plain line. */
export const lastLine = (t) => { const s = [...line(String(t == null ? "" : t).slice(0, 2000).replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^[ \t]*\|?[ \t]*:?-{3,}[-:| \t]*$/gm, "").replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, "").replace(/[*`~|]+|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, ""))]; return s.length > 120 ? s.slice(0, 119).join("").trimEnd() + "…" : s.join(""); };
export const cleanLook = (v, was = DEFAULT_LOOK) => {
  const o = v && typeof v === "object" ? v : {}, old = was && typeof was === "object" ? was : DEFAULT_LOOK;
  return { shape: typeof o.shape === "string" && /^[a-z][a-z0-9-]{0,23}$/.test(o.shape) ? o.shape : old.shape || DEFAULT_LOOK.shape, color: colorOk(o.color) ? o.color : old.color || DEFAULT_LOOK.color };
};
/** How a Mate sounds (its Edit window; the voice chat, public/mate-voice.js, and its phone calls): Grok's voices, the languages they are
 *  told to expect ("" finds out by itself), and the speeds they take. */
export const MATE_VOICES = Object.freeze(["eve", "ara", "rex", "leo", "sal", "carina", "zagan", "helix", "orion", "luna", "iris", "altair", "zenith", "perseus", "helios", "lux", "kepler", "rigel", "cosmo", "celeste", "ursa", "sirius", "lumen", "castor", "naksh", "atlas"]);
export const MATE_LANGS = Object.freeze(["", "en", "ar-EG", "ar-SA", "ar-AE", "bn", "zh", "fr", "de", "hi", "id", "it", "ja", "ko", "pt-BR", "pt-PT", "ru", "es-MX", "es-ES", "tr", "vi"]);
export const DEFAULT_SOUND = Object.freeze({ voice: "ara", lang: "", speed: 1 });
export const cleanSound = (v, was = DEFAULT_SOUND) => {
  const o = v && typeof v === "object" ? v : {}, old = was && typeof was === "object" ? { ...DEFAULT_SOUND, ...was } : DEFAULT_SOUND, n = Number(o.speed);
  return { voice: MATE_VOICES.includes(o.voice) ? o.voice : old.voice, lang: MATE_LANGS.includes(o.lang) ? o.lang : old.lang, speed: typeof o.speed === "number" && n >= 0.7 && n <= 1.5 ? Math.round(n * 10) / 10 : old.speed };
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
  if (b.sound !== undefined) {
    const s = b.sound, now = cleanSound(s, was && was.sound);
    if (!s || typeof s !== "object" || !["voice", "lang", "speed"].some((k) => s[k] !== undefined) || ["voice", "lang"].some((k) => s[k] !== undefined && now[k] !== s[k]) || (s.speed !== undefined && (typeof s.speed !== "number" || Math.abs(now.speed - s.speed) > 0.051))) return { error: "Give sound: a voice, a language and a speed from 0.7 to 1.5." };
    set.sound = now;
  }
  return { set };
}
/** What a card says when the browser it was about has been used by another chat since. */
export const BROWSER_MOVED = "Another Mate used the browser after this card, so its page is not open any more";
