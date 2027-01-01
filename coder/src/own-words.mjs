// What a server of ours ends a call with (own-servers.mjs): a Say, in plain words the AI reads and can repeat to the person; or a SignedOut, when the
// service turned the sign-in away. And how a long text is cut, and a thing found by its name.
export class Say extends Error { constructor(words) { super(words); this.name = "Say"; } }
export class SignedOut extends Error { constructor() { super("the sign-in was turned away"); this.name = "SignedOut"; } }

/** A long text from one place on, with words that say there is more. `same`: what has to be given again for the rest, like "\"id\" and \"subject\"". */
export function cutText(t, from = 0, same = "", max = 80_000) {
  const s = String(t || "").replace(/\r\n?/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim(), end = Math.min(s.length, from + max), cut = s.slice(from, end).replace(/[\uD800-\uDBFF]$/, "");
  if (from && from >= s.length) return "(That is past the end: it has " + s.length.toLocaleString("en-US") + " characters.)";
  return (from ? "(From character " + from.toLocaleString("en-US") + " on.)\n" : "") + (cut || "(empty)") + (end < s.length ? "\n\n(Cut here: it has " + s.length.toLocaleString("en-US") + " characters. For the rest ask again with " + (same ? "the same " + same + ", and " : "") + "\"from_character\": " + (from + cut.length) + ".)" : "");
}
/** Those of a list with this name (`of`: how one is called): exactly so, or else without a space at its start or end, which nobody sees and an AI leaves out. */
export function called(list, of, name) {
  const low = (x) => String(x || "").toLowerCase(), n = low(name), hit = list.filter((x) => low(of(x)) === n); return hit.length ? hit : list.filter((x) => low(of(x)).trim() === n.trim());
}
