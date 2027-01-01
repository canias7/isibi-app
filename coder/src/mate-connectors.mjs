// CONNECTING A TOOL FROM THE MATES' PAGE, IN PLAIN WORDS (2026-12-26). The Mates have connectors of their own (coder-mcp.mjs SIDES): what goes
// wrong while one is added is said in a sentence, with no server's words and no codes; Coder's page says what is common the same way, and keeps
// the longer ones that help somebody with a server of their own (2026-12-30).
import { CONNECTORS_MAX } from "./coder-mcp.mjs";
import { ACCOUNTS_MAX } from "../container/connector-accounts.mjs";

export const CANT_LINK = "This tool can’t be added with a link.";
/** Why it wasn't connected. `again`: one that is on the list already, whose sign-in was asked for again. */
export function whyNotConnected(e, { again = false } = {}) {
  const s = String((e && e.message) || e || "");
  if (/starting with https/.test(s)) return "That isn’t a web address that can be used. It starts with https://.";
  if (/address is too long/.test(s)) return "That address is too long.";
  if (/on a private network/.test(s)) return "That address is on a private network. Use the tool’s public address, which starts with https://.";
  if (/^at most \d+ connectors/.test(s)) return "You have " + CONNECTORS_MAX + " connectors, the most there can be. Disconnect one first.";
  if (/already on your list/.test(s)) return "That one is already in your connectors. For another account of it, open it and press “Add another account”.";
  if (/accounts of one connector/.test(s)) return "This connector has " + ACCOUNTS_MAX + " accounts, the most there can be. Disconnect one first.";
  if (e && Number(e.status) === 429) return "That app is being asked too often right now. Try again in a few minutes.";
  if (e && e.moved === true) return again ? "This app has moved to another address. Disconnect it and add it again." : "That address sends us on to one that can’t be used. Check it and try again.";
  if (/too large to keep/.test(s)) return "That app has more tools than can be kept here.";
  if (/no such account/.test(s)) return "That account isn’t there any more.";
  if (/no such connector/.test(s)) return "That connector isn’t there any more.";
  // (The tool answered; its sign-in is what couldn't be begun.)
  if (e && e.signIn === true) return again || /could not be reached/.test(s) ? "Its sign-in couldn’t be opened. Try again in a minute." : CANT_LINK;
  if (e && Number(e.status) >= 500) return "That address isn’t working right now. Try again later.";
  if (/could not be reached|did not answer|closed the connection|gave no answer|said nothing|went on for over|did not end/.test(s)) return "Nothing answered at that address. Check it and try again.";
  return "There’s no connector at that address. Check it and try again.";
}
const SILENT = /could not be reached|did not answer|closed the connection|gave no answer|said nothing|went on for over|did not end/;
/** On Coder's page: the common ones as above; any other as it is, about "the connector's server". */
export function whyNotConnectedCoder(e, how) {
  const s = String((e && e.message) || e || ""), n = Number(e && e.status);
  // (A wrong address, a page that is no connector: the same sentence, which says what to do. Not its sign-in's own page missing.)
  if (n === 429 || n >= 500 || (e && e.signIn !== true && (n === 404 || n === 410 || e.unreadable === true)) || (e && e.moved === true) || /starting with https|address is too long|on a private network|^at most \d+ connectors|already on your list|accounts of one connector|too large to keep|no such (?:account|connector)/.test(s) || (SILENT.test(s) && !(e && e.signIn === true))) return whyNotConnected(e, how);
  return own(s).slice(0, 300);
}
const own = (s) => { const t = String(s).replace(/\b(the|this|that) MCP server(?=[’']s\b)/gi, "$1 connector").replace(/\b(the|this|that) MCP server\b/gi, "$1 connector’s server"); return t.charAt(0).toUpperCase() + t.slice(1); };
/** (The page says the same as it comes back from the sign-in: public/mate-connectors.js, NOACCESS.) */
const NO_ACCESS = "You’re signed in, but it says no to this account. Its plan or its administrator may not allow this.";
/** Why one on the list isn't working, from what was kept of it (`error`): what it means and what to do. `mates`: no server's words at all. */
export function whyNotWorking(error, mates = false) {
  const s = String(error || ""); if (!s) return "";
  if (/answered 429/.test(s)) return "It is being asked too often right now. Press Reconnect in a few minutes.";
  if (/answered 5\d\d|sign-in server refused \((?:429|5\d\d)\b/.test(s) || SILENT.test(s)) return "It isn’t answering right now. Press Reconnect in a few minutes.";
  // (Signed in, and its tools are not for this account: coder-mcp.mjs saidNo. Its own words on Coder's page alone, as any other's. 2027-01-01.)
  if (/said no to this account/.test(s)) { const w = /\(403\): (.+)$/s.exec(s); return NO_ACCESS + (w && !mates ? " It said: “" + w[1].replace(/[“”"]/g, "").replace(/\.$/, "") + "”." : ""); }
  if (/too large to keep/.test(s)) return "It has more tools than can be kept here.";
  return mates && /MCP server/.test(s) ? "Something is wrong on its side. Press Reconnect. If that doesn’t help, disconnect it and connect it again." : own(s);
}
