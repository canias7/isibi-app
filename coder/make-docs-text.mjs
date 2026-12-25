// CODER'S GUIDE, CARRIED ON THE MACHINE (live re-test 2026-12-03: the coder-guide helper could not open gofarther.dev/docs,
// because a chat's network may not allow that host). The /docs page (public/docs.html) as plain text, in the machine's
// image: a web_fetch of Coder's guide page is answered from it without the network (container/coder-agent.mjs).
//
//   node make-docs-text.mjs          writes container/coder-docs.txt
//   node make-docs-text.mjs --check  fails if container/coder-docs.txt is not up to date (test/live-fixes-1203.test.mjs)
//
// Change the /docs page, then run it again.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("./public/docs.html", import.meta.url));
export const DOCS_TEXT_FILE = fileURLToPath(new URL("./container/coder-docs.txt", import.meta.url));
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", rarr: "→", larr: "←", mdash: "—", ndash: "–", hellip: "…", times: "×" };

export function docsText(html) {
  let s = String(html);
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(s);
  if (body) s = body[1];
  s = s.replace(/<!--[\s\S]*?-->/g, ""); // (a part kept ready for later, like the teams' Messages, is not in it)
  s = s.replace(/<(script|style|noscript|svg|nav)\b[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/<h([1-6])[^>]*>/gi, (_, n) => "\n\n" + "#".repeat(Number(n)) + " ").replace(/<\/h[1-6]>/gi, "\n");
  s = s.replace(/<li[^>]*>/gi, "\n- ").replace(/<(br|hr)\b[^>]*>/gi, "\n").replace(/<\/(p|div|section|ul|ol|table|tr|pre|blockquote|dl|dd|dt|header|footer|article|main)>/gi, "\n").replace(/<\/t[dh]>/gi, " | ");
  s = s.replace(/<[^>]+>/g, "");
  s = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m));
  s = s.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return "Coder's guide (gofarther.dev/docs)\n\n" + s + "\n";
}

export const docsTextNow = () => docsText(readFileSync(SRC, "utf8"));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const want = docsTextNow();
  if (process.argv.includes("--check")) {
    if (!existsSync(DOCS_TEXT_FILE) || readFileSync(DOCS_TEXT_FILE, "utf8") !== want) { console.error("container/coder-docs.txt is out of date: run node make-docs-text.mjs"); process.exit(1); }
  } else writeFileSync(DOCS_TEXT_FILE, want);
}
