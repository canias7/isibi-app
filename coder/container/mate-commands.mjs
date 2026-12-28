// WHAT A COMMAND OF MATE'S DOES THAT ANOTHER ROW OF THE PERMISSIONS PAGE IS FOR (2026-12-26): `cat notes.txt` reads a file as Read files
// does, `echo x > a.txt` makes one, `curl https://…` reads a web page, `server &` stays in the background. With that row on Never or Ask,
// the command goes by it too, so a command is never the way round a choice the owner made. Only what the command says plainly, by the
// programs it names: what a script does inside is not seen here (Mate is told Never means not another way either).
import { parseShell, progName, unwrapped } from "./coder-shell.mjs";

const READS = new Set(["cat", "tac", "nl", "head", "tail", "less", "more", "bat", "batcat", "xxd", "od", "hexdump", "strings", "sed", "awk", "gawk", "cut", "sort", "uniq", "wc", "diff", "base64", "pdftotext", "markitdown", "docx2txt", "pandoc", "jq", "yq", "zcat", "gzcat", "bzcat", "xzcat", "zless", "paste", "comm", "column", "rev", "fold", "fmt"]);
/** These take words first (a script, a pattern), then the files. */
const WORDS_FIRST = new Set(["sed", "awk", "gawk", "grep", "egrep", "fgrep", "jq", "yq"]);
/** The options whose value is the next word, so it isn't read as a file. */
const VALUE = { markitdown: /^(?:-[oxmcdep]|--(?:output|extension|mime-type|charset))$/, pandoc: /^(?:-[ofrtwVMHBAcL]|--(?:output|from|to|read|write|metadata|variable|css|template|pdf-engine|reference-doc|resource-path))$/, jq: /^--(?:indent|tab)$/, paste: /^-d$/, column: /^-[sNco]$/, fold: /^-w$/, fmt: /^-w$/, unzip: /^-[dPx]$/, head: /^-[nc]$/, tail: /^-[ncs]$/, awk: /^-[Fvf]$/, gawk: /^-[Fvf]$/, cut: /^-[dfcb]$/, sort: /^-[ktoST]$/, uniq: /^-[fsw]$/, grep: /^-[efABCm]$/, egrep: /^-[efABCm]$/, fgrep: /^-[efABCm]$/, sed: /^-[efl]$/, xxd: /^-[lscgo]$/, od: /^-[AtNjw]$/, hexdump: /^-[ensf]$/, strings: /^-[net]$/, base64: /^-w$/, bat: /^-[lrH]$/, less: /^-[pPx]$/, nl: /^-[bwsn]$/, curl: /^-[oHdXuAeFbcmTwxrKyYzEQ]$|^--(?:output|header|data(?:-\w+)?|request|user|user-agent|referer|form|cookie|cookie-jar|max-time|connect-timeout|retry|write-out|proxy)$/, wget: /^-[OoPUtTaBe]$/, tee: /^$/ };
const MAKES = new Set(["touch", "tee", "cp", "mv", "install", "ln", "scp", "rsync", "unzip"]);
const FINDS = new Set(["rg", "ag", "ack", "find", "fd", "fdfind", "locate"]), GREPS = new Set(["grep", "egrep", "fgrep"]);
const WEB = new Set(["curl", "wget", "http", "https", "lynx", "w3m", "links"]);
const STAYS = new Set(["nohup", "setsid", "disown", "daemonize"]), ENDS = new Set(["kill", "pkill", "killall"]);
const NO_FILE = /^(?:\/dev\/(?:null|stdout|stderr|stdin|tty|fd\/\d+)|&?\d+|-)$/;
const HERE = /^(?:https?:\/\/)?(?:localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)(?=[:/]|$)/i;

/** Word, Excel, PowerPoint and PDF files are made with commands: one stays under Commands alone while Write is on Ask (2026-12-28). */
const DOC = /\.(?:docx?|xlsx?|pptx?|pdf)["']?$/i;
function bashRows(command, docs = false, notes = null) {
  const out = new Set(), r = parseShell(command), own = (f) => (notes && f && notes(f) ? !!out.add("t_memory") : false);
  if (r.background) out.add("t_bg");
  for (const c of [...r.commands, ...r.hidden]) {
    for (const x of c.redirects || []) {
      if (x.heredoc || !x.target || x.op === "<<<" || NO_FILE.test(x.target.text)) continue;
      if (docs && !/^</.test(x.op) && (DOC.test(x.target.text) || own(x.target.text))) continue;
      out.add(/^</.test(x.op) ? "t_read" : "t_write");
    }
    // (nohup and the like are looked for in front, where they are taken off to read the command itself.)
    if ((c.words || []).some((w, i) => !w.quoted && STAYS.has(progName(w.text)) && (i === 0 || !(c.words[i - 1].text || "").startsWith("-")) && i < 4)) out.add("t_bg");
    const w = unwrapped(c.words || []), prog = w[0] ? progName(w[0].text) : "", args = w.slice(1).map((x) => x.text), takes = VALUE[prog];
    const named = args.filter((a, i) => a && a !== "-" && !a.startsWith("-") && !(takes && i > 0 && takes.test(args[i - 1])) && !(prog === "jq" && [1, 2].some((n) => /^--(?:arg|argjson)$/.test(args[i - n]))));
    const last = named[named.length - 1] || "", scripted = args.some((a) => /^(?:-[ef]|--expression|--regexp|--file)/.test(a));
    if ((prog === "sed" && args.some((a) => /^-[a-zA-Z]*i/.test(a) || /^--in-place(=|$)/.test(a))) || (prog === "perl" && args.some((a) => /^-[a-zA-Z0-9]*i/.test(a))) || ["patch", "truncate", "ed"].includes(prog)) { if (!(prog === "sed" && named.length === (scripted ? 1 : 2) && own(last))) out.add("t_edit"); continue; }
    const files = named.slice(WORDS_FIRST.has(prog) && !scripted ? 1 : 0).filter((a) => !NO_FILE.test(a));
    if (GREPS.has(prog) ? files.length || args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || /^--(?:dereference-)?recursive$/.test(a)) : FINDS.has(prog)) out.add("t_find");
    else if (READS.has(prog) && files.length) out.add("t_read");
    if (WEB.has(prog) && !named.some((a) => HERE.test(a)) && named.some((a) => /^https?:\/\//i.test(a) || /^[\w-]+(?:\.[\w-]+)+(?:[:/?]|$)/.test(a))) {
      out.add("t_fetch");
      const into = args[args.findIndex((a) => /^(?:-[a-zA-Z]*[oO]|--output(?:-document)?)$/.test(a)) + 1];
      if (prog === "wget" ? !args.includes("--spider") && !args.some((a) => /^-[a-zA-Z]*O-$/.test(a)) && !(args.some((a) => /^-[a-zA-Z]*O$/.test(a)) && NO_FILE.test(into)) : prog === "curl" && (args.some((a) => /^-[a-zA-Z]*O$/.test(a) || a === "--remote-name") || (args.some((a) => /^(?:-[a-zA-Z]*o|--output)$/.test(a)) && !NO_FILE.test(into)))) out.add("t_write");
    }
    if (ENDS.has(prog) && !args.includes("-0") && !args.includes("-l")) out.add("t_stop");
    if (docs && DOC.test(["markitdown", "pandoc"].includes(prog) ? (args[args.findIndex((a) => /^(?:-o|--output)$/.test(a)) + 1] || "") : last) && (["markitdown", "pandoc"].includes(prog) || MAKES.has(prog))) continue;
    if (prog === "tee" && named.length === 1 && own(last)) continue;
    if (["markitdown", "pandoc"].includes(prog) && args.some((a, i) => (/^(?:-o|--output)$/.test(a) && !NO_FILE.test(args[i + 1] || "-")) || /^(?:-o|--output=)[^-=\s]/.test(a))) out.add("t_write");
    if (prog === "docx2txt" && files.length > 1) out.add("t_write");
    // (unzip that only lists, tries or prints what is inside makes nothing: it reads.)
    if (prog === "unzip" && args.some((a) => /^-[a-zA-Z]*[lptvZz]/.test(a))) { if (named.length) out.add("t_read"); continue; }
    if (MAKES.has(prog) && named.length) out.add(NO_FILE.test(last) ? (prog === "tee" ? "" : "t_read") : "t_write");
    if (prog === "dd") for (const a of args) { if (/^of=/.test(a) && !NO_FILE.test(a.slice(3))) out.add("t_write"); if (/^if=/.test(a) && !/^if=\/dev\//.test(a)) out.add("t_read"); }
    if (["tar", "bsdtar"].includes(prog) && (/^-?[a-zA-Z]*[cx]/.test(args[0] || "") || args.some((a) => /^-[a-zA-Z]*[cx]|^--(?:create|extract|get)$/.test(a)))) out.add("t_write");
  }
  out.delete("");
  return out;
}

const PS = [
  ["t_read", /(?:^|[\s;|&({])(?:get-content|gc|cat|type)\s+[^\s|;]/i], ["t_find", /(?:^|[\s;|&({])(?:(?:select-string|sls|findstr)\s[^|;]*\s|(?:get-childitem|gci|dir|ls)\s[^|;]*-(?:recurse|r|s)\b)/i],
  ["t_write", /(?:^|[\s;|&({])(?:set-content|sc|out-file|tee-object|new-item|ni|copy-item|cp|copy|cpi|move-item|mv|move|mi|export-csv)\s|(?<![-=0-9])[0-9*]?>{1,2}\s*(?!\$null|&)[^\s>=]/i], ["t_edit", /(?:^|[\s;|&({])(?:add-content|ac)\s/i],
  ["t_fetch", /(?:^|[\s;|&({])(?:invoke-webrequest|iwr|invoke-restmethod|irm|curl(?:\.exe)?|wget|start-bitstransfer)\s(?![^|;]*(?:localhost|127\.0\.0\.1))/i],
  ["t_bg", /(?:^|[\s;|&({])(?:start-job|sajb|start-process|saps|start-threadjob)\b|&\s*$/i], ["t_stop", /(?:^|[\s;|&({])(?:stop-process|spps|kill|taskkill|stop-job)\b/i],
];

/** The keys of the other rows a command falls under (never its own, Commands). `name`: bash, powershell or monitor. `docs`: without the office files and PDFs it makes; `notes`: whether a path is
 *  one of Mate's own notes files (remembering, not writing a file). */
export function commandRows(name, command, { docs = false, notes = null } = {}) {
  const cmd = String(command || "");
  if (!cmd.trim()) return [];
  if (name === "powershell") return PS.filter(([, re]) => re.test(cmd)).map(([k]) => k);
  try { return [...bashRows(cmd, docs, notes)]; } catch { return []; }
}

/** Programs that only get ready for the file or say something: not worth a line of their own on its card. */
const QUIET = new Set(["cd", "mkdir", "echo", "printf", "cat", "true", ":", "set", "test", "[", "pwd", "ls", "sleep", "exit", "umask"]);
/**
 * THE FILES A COMMAND WRITES, for the card it asks with (2026-12-28): { files: [{ path, from?, copy?, edit?, adds? }], others: [programs it runs besides] }.
 * `from`: the site it comes from; `copy`: the file it is made of. Only what the command says plainly: a name that is made up as it runs is left out.
 */
export function filesMade(command) {
  const files = [], others = new Set(); let r; try { r = parseShell(String(command || "")); } catch { return { files, others: [] }; }
  const plain = (w) => w && w.text && !w.expand && !w.subst && !w.glob && !NO_FILE.test(w.text) ? w.text : "", last = (p) => String(p).replace(/\/+$/, "").split("/").pop();
  const add = (path, more = {}) => { if (path && !files.some((f) => f.path === path)) files.push({ path, ...Object.fromEntries(Object.entries(more).filter(([, v]) => v)) }); };
  const site = (l) => { for (const x of l) { const m = /^(?:https?:\/\/)?(?:[^@/\s]*@)?((?:[\w-]+\.)+[a-z][\w-]*)(?=[:/?#]|$)/i.exec(x); if (m) return m[1].toLowerCase(); } return ""; };
  let piped = "";
  for (const c of [...r.commands, ...r.hidden]) {
    const w = unwrapped(c.words || []) || [], prog = w[0] ? progName(w[0].text) : "", rest = w.slice(1), args = rest.map((x) => x.text), takes = VALUE[prog], n0 = files.length;
    const named = rest.filter((x, i) => x.text && !x.text.startsWith("-") && !(takes && i > 0 && takes.test(args[i - 1]))), val = (re) => { const i = args.findIndex((a) => re.test(a)); return i >= 0 ? rest[i + 1] : null; }, joined = (re) => { const m = args.map((a) => re.exec(a)).find(Boolean); return m && !/[$`*?]/.test(m[1]) ? m[1] : ""; };
    const src = WEB.has(prog) ? site(named.map((x) => x.text)) : "", from = src || (c.afterPipe ? piped : ""); if (!c.afterPipe) piped = ""; if (src) piped = src;
    for (const x of c.redirects || []) if (!x.heredoc && x.target && !/^</.test(x.op) && x.op !== "<<<" && x.fd !== "2" && x.op !== ">&") add(plain(x.target), { from, adds: x.op === ">>" });
    if (WEB.has(prog)) {
      const urls = named.map((x) => x.text), byUrl = () => { const u = urls.find((x) => /[./]/.test(x)) || "", p = u.replace(/^https?:\/\//i, "").replace(/[?#].*$/, ""); return p.includes("/") && !p.endsWith("/") ? last(p) : prog === "wget" ? "index.html" : ""; };
      const dir = prog === "wget" ? plain(val(/^(?:-[a-zA-Z]*P|--directory-prefix)$/)) : plain(val(/^--output-dir$/)), put = (p) => add(p && dir && !p.startsWith("/") ? dir.replace(/\/+$/, "") + "/" + p : p, { from });
      if (prog === "curl") { const o = val(/^(?:-[a-zA-Z]*o|--output)$/); if (o) put(plain(o)); else if (joined(/^--output=(.+)$/)) put(joined(/^--output=(.+)$/)); else if (args.some((a) => /^-[a-zA-Z]*O$/.test(a) || a === "--remote-name")) put(byUrl()); }
      else if (prog === "wget" && !args.includes("--spider") && !args.some((a) => /^-[a-zA-Z]*O-$/.test(a))) { const o = val(/^(?:-[a-zA-Z]*O|--output-document)$/); put(o ? plain(o) : joined(/^--output-document=(.+)$/) || (args.some((a) => /^-[a-zA-Z]*[Oi]/.test(a) || /^--(?:output-document|input-file)/.test(a)) ? "" : byUrl())); }
    } else if (prog === "tee") for (const x of named) add(plain(x), { from, adds: args.some((a) => /^(?:-[a-zA-Z]*a|--append)$/.test(a)) });
    else if (prog === "touch") for (const x of named) add(plain(x));
    else if (["cp", "mv", "install", "ln", "scp", "rsync"].includes(prog) && named.length > 1) { const to = plain(named[named.length - 1]), of = named.slice(0, -1).map(plain).filter(Boolean); if (to && (to.endsWith("/") || /^\.{1,2}$/.test(to) || of.length > 1)) for (const x of of) add(to.replace(/\/+$/, "") + "/" + last(x), { copy: x }); else add(to, { copy: of[0] }); }
    else if (["markitdown", "pandoc"].includes(prog)) { const o = val(/^(?:-o|--output)$/); add(o ? plain(o) : joined(/^(?:--output=|-o)(.+)$/), { copy: named.map(plain).find(Boolean) }); }
    else if (prog === "docx2txt" && named.length > 1) add(plain(named[1]), { copy: plain(named[0]) });
    else if (prog === "dd") add(joined(/^of=(.+)$/));
    else if (prog === "sed" && args.some((a) => /^-[a-zA-Z]*i/.test(a) || /^--in-place(=|$)/.test(a))) for (const x of named.slice(args.some((a) => /^(?:-[ef]|--expression|--file)/.test(a)) ? 0 : 1)) add(plain(x), { edit: true });
    if (prog && files.length === n0 && !QUIET.has(prog) && !(src && !(c.redirects || []).length && r.commands.some((y) => y.afterPipe))) others.add(prog);
  }
  return { files, others: [...others].slice(0, 6) };
}
