// CONNECTING A TOOL FROM THE MATES' PAGE, IN PLAIN WORDS (2026-12-26). The Mates have connectors of their own (coder-mcp.mjs SIDES): what goes
// wrong while one is added is said in a sentence, with no server's words and no codes; Coder's page shows its own, longer ones.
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
