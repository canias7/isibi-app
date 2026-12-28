/**
 * A MATE'S PAGE TOOLS (2026-12-28): Coder's own, `artifact`, `page_comments` and `page_data`, run by the same code (coder-resources.mjs,
 * coder-artifact-comments.mjs, coder-artifact-data.mjs; the pages: src/coder-artifacts.mjs), told in a Mate's words. The tool a Mate always
 * had for pages keeps its name, `page`. What is a Mate's alone: `live` (mate-live.mjs), numbers that refresh and buttons that ask each time;
 * and its cards, which end its turn (coder-agent.mjs matePageAsk).
 */
import { ARTIFACT_TOOL } from "./coder-resources.mjs";
import { ARTIFACT_COMMENTS_TOOL } from "./coder-artifact-comments.mjs";
import { ARTIFACT_DATA_TOOL } from "./coder-artifact-data.mjs";
import { PAGE_TYPE_DESCRIPTION } from "./coder-page-quickstart.mjs";
import { LIVE_PARAM } from "./mate-live.mjs";

/** The three, by a Mate's names. They go by one row of its Permissions page: the page tool's. */
export const MATE_PAGE_TOOL_NAMES = Object.freeze(["page", "page_comments", "page_data"]);
export const pageRowName = (name) => (MATE_PAGE_TOOL_NAMES.includes(name) ? "page" : name);

const WORDS = [
  [/\bon the (?:owner's )?Pages page\b/g, "under Pages in Storage, which is under More"],
  [/Coder \(or a Mate\)/g, "you"],
  [/\b[Tt]he Artifact tool\b/g, (m) => (m[0] === "T" ? "The" : "the") + " page tool"], [/\bcall Artifact again\b/g, "call page again"], [/\bas an Artifact: a web page\b/g, "as a page: a web page"],
  [/\bthe artifact tool\b/g, "the page tool"], [/\bterminal text\b/g, "a message in the chat"], [/\ban annotated diff, /g, ""], [/ \(not one that belongs in the repository\)/g, ""],
  [/\bCoder really provides\b/g, "that really work here"], [/\bask Coder one short question\b/g, "ask the AI one short question"], [/\bthe page types Coder can start from\b/g, "the page types you can start from"],
  [/\bsentToCoder\b/g, "\u0000"], [/\bsend to Coder\b/g, "send to you"], [/\bsent to Coder\b/g, "sent to you"], [/\b(?:press )?Send to Coder\b/g, (m) => (m.startsWith("press") ? "press the thread's Send button" : "the thread's Send button")],
  [/\breplies in the thread as Coder\b/g, "replies in the thread as you"], [/\bCoder already replied\b/g, "you already replied"], [/\bCoder's server\b/g, "the server"], [/\bCoder's chats\b/g, "chats"],
  [/\bCoder (?:has|had) one\b/g, "there is one"], [/\(Coder has ([\d.]+)\)/g, "($1 is the one there is)"], [/\ba runtime version Coder has \(it has /g, "a runtime version there is (there is "], [/\bCoder has /g, "there are "],
  [/\bCoder's (?=artifacts|pages|page types)/g, "the owner's "], [/\bCoder's page viewer\b/g, "the page viewer"], [/\bCoder's viewer\b/g, "the page viewer"], [/\bCoder's key\b/g, "the app's key"],
  [/\bCoder shows\b/g, "the app shows"], [/\bCoder runs it\b/g, "The app runs it"], [/\bCoder kept\b/g, "the app kept"], [/\bCoder's\b/g, "the app's"], [/\bCoder\b/g, "the app"],
  // (The word: a page, everywhere but in the capability named `artifact` and the source { artifact, path }.)
  [/(?<![`{(]|state, |user, )\b(an? )?(existing |new |separate |published |typed )?([Aa])rtifact(s?)\b(?!`|[,:] (?:path|sample)|\(| \(\{\}\))/g, (m, a, w, A, s) => (a ? "a " : "") + (w || "") + (A === "A" && !a && !w ? "Page" : "page") + s],
  [/\u0000/g, "sentToCoder"],
];
/** Coder's words for its pages, as a Mate is told them (a tool's description, an error, a card). */
export const pageWords = (text) => WORDS.reduce((s, [re, to]) => s.replace(re, to), String(text));
const told = (v) => (typeof v === "string" ? pageWords(v) : Array.isArray(v) ? v : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "enum" || k === "pattern" || k === "required" ? x : told(x)])) : v);
const asMate = (t, name, description, more = {}) => Object.freeze({ type: "function", function: { ...t.function, name, description, parameters: { ...told(t.function.parameters), properties: { ...told(t.function.parameters.properties), ...more } } } });

const ASKS = "The owner is asked before a page is published.", SKILLS = "\n\n" + PAGE_TYPE_DESCRIPTION.slice(PAGE_TYPE_DESCRIPTION.indexOf("**Before writing a page by hand**"));
const MATE_ASKS = "**When the owner is asked**: a page you publish is private to them and nothing asks. A public link (`public: true`), a change to a page anyone can open, and a delete wait for their yes on a card: your turn ends there, and after their yes you make the very same call again. Sharing it with people by name is theirs to do, with Share on the page.\n\n**Live pages** (`live`, only yours): numbers in the page that are read again from one of the owner's connected apps each time they open or refresh it, and buttons that run one of their schedules or one connected app's tool. Every press of a button asks them first. A page that needs a connected app for everyone who opens it declares the `mcp` capability instead.";
export const MATE_PAGE_TOOL = asMate(ARTIFACT_TOOL, "page", pageWords(ARTIFACT_TOOL.function.description.replace(SKILLS, "").replace(ASKS, "\u0001")).replace("\u0001", MATE_ASKS) + " Write a page's file in pages/ in your folder (pages/trip.html): writing one there doesn't ask the owner first, as other files may.", { live: LIVE_PARAM });
export const MATE_COMMENTS_TOOL = asMate(ARTIFACT_COMMENTS_TOOL, "page_comments", pageWords(ARTIFACT_COMMENTS_TOOL.function.description));
export const MATE_DATA_TOOL = asMate(ARTIFACT_DATA_TOOL, "page_data", pageWords(ARTIFACT_DATA_TOOL.function.description));
/** The app named in a card's words: "Coder wants to delete…" is Mate here. */
export const cardWords = (t) => pageWords(String(t || "").replace(/\bCoder (wants|can't)\b/g, "Mate $1"));
