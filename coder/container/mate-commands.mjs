// WHAT A COMMAND OF MATE'S DOES THAT ANOTHER ROW OF THE PERMISSIONS PAGE IS FOR (2026-12-26): `cat notes.txt` reads a file as Read files
// does, `echo x > a.txt` makes one, `curl https://…` reads a web page, `server &` stays in the background. With that row on Never or Ask,
// the command goes by it too, so a command is never the way round a choice the owner made. Only what the command says plainly, by the
// programs it names: what a script does inside is not seen here (Mate is told Never means not another way either).
import { parseShell, progName, unwrapped } from "./coder-shell.mjs";

const READS = new Set(["cat", "tac", "nl", "head", "tail", "less", "more", "bat", "batcat", "xxd", "od", "hexdump", "strings", "sed", "awk", "gawk", "cut", "sort", "uniq", "wc", "diff", "base64", "pdftotext"]);
/** These take words first (a script, a pattern), then the files. */
const WORDS_FIRST = new Set(["sed", "awk", "gawk", "grep", "egrep", "fgrep"]);
/** The options whose value is the next word, so it isn't read as a file. */
const VALUE = { head: /^-[nc]$/, tail: /^-[ncs]$/, awk: /^-[Fvf]$/, gawk: /^-[Fvf]$/, cut: /^-[dfcb]$/, sort: /^-[ktoST]$/, uniq: /^-[fsw]$/, grep: /^-[efABCm]$/, egrep: /^-[efABCm]$/, fgrep: /^-[efABCm]$/, sed: /^-[efl]$/, xxd: /^-[lscgo]$/, od: /^-[AtNjw]$/, hexdump: /^-[ensf]$/, strings: /^-[net]$/, base64: /^-w$/, bat: /^-[lrH]$/, less: /^-[pPx]$/, nl: /^-[bwsn]$/, curl: /^-[oHdXuAeFbcmTwxrKyYzEQ]$|^--(?:output|header|data(?:-\w+)?|request|user|user-agent|referer|form|cookie|cookie-jar|max-time|connect-timeout|retry|write-out|proxy)$/, wget: /^-[OoPUtTaBe]$/, tee: /^$/ };
const MAKES = new Set(["touch", "tee", "cp", "mv", "install", "ln", "scp", "rsync", "unzip"]);
const FINDS = new Set(["rg", "ag", "ack", "find", "fd", "fdfind", "locate"]), GREPS = new Set(["grep", "egrep", "fgrep"]);
const WEB = new Set(["curl", "wget", "http", "https", "lynx", "w3m", "links"]);
const STAYS = new Set(["nohup", "setsid", "disown", "daemonize"]), ENDS = new Set(["kill", "pkill", "killall"]);
const NO_FILE = /^(?:\/dev\/(?:null|stdout|stderr|stdin|tty|fd\/\d+)|&?\d+|-)$/;
const HERE = /^(?:https?:\/\/)?(?:localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)(?=[:/]|$)/i;

function bashRows(command) {
  const out = new Set(), r = parseShell(command);
  if (r.background) out.add("t_bg");
  for (const c of [...r.commands, ...r.hidden]) {
    for (const x of c.redirects || []) {
      if (x.heredoc || !x.target || x.op === "<<<" || NO_FILE.test(x.target.text)) continue;
      out.add(/^</.test(x.op) ? "t_read" : "t_write");
    }
    // (nohup and the like are looked for in front, where they are taken off to read the command itself.)
    if ((c.words || []).some((w, i) => !w.quoted && STAYS.has(progName(w.text)) && (i === 0 || !(c.words[i - 1].text || "").startsWith("-")) && i < 4)) out.add("t_bg");
    const w = unwrapped(c.words || []), prog = w[0] ? progName(w[0].text) : "", args = w.slice(1).map((x) => x.text), takes = VALUE[prog];
    const named = args.filter((a, i) => a && a !== "-" && !a.startsWith("-") && !(takes && i > 0 && takes.test(args[i - 1])));
    const last = named[named.length - 1] || "", scripted = args.some((a) => /^(?:-[ef]|--expression|--regexp|--file)/.test(a));
    if ((prog === "sed" && args.some((a) => /^-[a-zA-Z]*i/.test(a) || /^--in-place(=|$)/.test(a))) || (prog === "perl" && args.some((a) => /^-[a-zA-Z0-9]*i/.test(a))) || ["patch", "truncate", "ed"].includes(prog)) { out.add("t_edit"); continue; }
    const files = named.slice(WORDS_FIRST.has(prog) && !scripted ? 1 : 0).filter((a) => !NO_FILE.test(a));
    if (GREPS.has(prog) ? files.length || args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || /^--(?:dereference-)?recursive$/.test(a)) : FINDS.has(prog)) out.add("t_find");
    else if (READS.has(prog) && files.length) out.add("t_read");
    if (WEB.has(prog) && !named.some((a) => HERE.test(a)) && named.some((a) => /^https?:\/\//i.test(a) || /^[\w-]+(?:\.[\w-]+)+(?:[:/?]|$)/.test(a))) {
      out.add("t_fetch");
      const into = args[args.findIndex((a) => /^(?:-[a-zA-Z]*[oO]|--output(?:-document)?)$/.test(a)) + 1];
      if (prog === "wget" ? !args.includes("--spider") && !args.some((a) => /^-[a-zA-Z]*O-$/.test(a)) && !(args.some((a) => /^-[a-zA-Z]*O$/.test(a)) && NO_FILE.test(into)) : prog === "curl" && (args.some((a) => /^-[a-zA-Z]*O$/.test(a) || a === "--remote-name") || (args.some((a) => /^(?:-[a-zA-Z]*o|--output)$/.test(a)) && !NO_FILE.test(into)))) out.add("t_write");
    }
    if (ENDS.has(prog) && !args.includes("-0") && !args.includes("-l")) out.add("t_stop");
    if (MAKES.has(prog) && named.length) out.add(NO_FILE.test(last) ? (prog === "tee" ? "" : "t_read") : "t_write");
    if (prog === "dd") for (const a of args) { if (/^of=/.test(a) && !NO_FILE.test(a.slice(3))) out.add("t_write"); if (/^if=/.test(a) && !/^if=\/dev\//.test(a)) out.add("t_read"); }
    if (["tar", "bsdtar"].includes(prog) && /^-?[a-zA-Z]*[cx]|^--(?:create|extract)/.test(args[0] || "")) out.add("t_write");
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

/** The keys of the other rows a command falls under (never its own, Commands). `name`: bash, powershell or monitor. */
export function commandRows(name, command) {
  const cmd = String(command || "");
  if (!cmd.trim()) return [];
  if (name === "powershell") return PS.filter(([, re]) => re.test(cmd)).map(([k]) => k);
  try { return [...bashRows(cmd)]; } catch { return []; }
}
