// THE POWERSHELL TOOL (Bash docs pass 6, the owner, 2026-11-10: "yea do all of them"): Claude Code's PowerShell tool, which
// is opt-in on Linux ("Linux, macOS, and WSL: the tool is opt-in"; "Set CLAUDE_CODE_USE_POWERSHELL_TOOL=1"; "the tool requires
// PowerShell 7 or later: install pwsh"), here with the environment's CODER_USE_POWERSHELL_TOOL, on the full machine image,
// which has pwsh. Its description (Claude Code 2.1.322's own, with Coder's tool names), its rules ("PowerShell permission rules
// use the same shape as Bash rules … Common aliases are canonicalized before matching … Matching is case-insensitive"; "Pipeline
// operators |, statement separators ;, and on PowerShell 7+ the chain operators && and || split a compound command into
// subcommands. Every subcommand must be allowed"), and how it runs: "-ExecutionPolicy Bypass at process scope only" unless
// CODER_POWERSHELL_RESPECT_EXECUTION_POLICY, -NonInteractive, stdin from the null device, no profile, plain-text errors, and
// "Working directory persists between commands; shell state (variables, functions) does not".
//
// No node: modules here (Coder's Worker loads coder-perms.mjs, which uses this file).

/** Claude Code's common aliases, canonicalized before a rule matches ("PowerShell(Get-ChildItem *) matches gci, ls, and dir"). */
export const PS_ALIASES = Object.freeze({
  ls: "get-childitem", dir: "get-childitem", gci: "get-childitem",
  cd: "set-location", sl: "set-location", chdir: "set-location",
  cat: "get-content", gc: "get-content", type: "get-content",
  rm: "remove-item", del: "remove-item", erase: "remove-item", rd: "remove-item", ri: "remove-item", rmdir: "remove-item",
  cp: "copy-item", copy: "copy-item", cpi: "copy-item", mv: "move-item", move: "move-item", mi: "move-item",
  echo: "write-output", write: "write-output", pwd: "get-location", gl: "get-location", sls: "select-string",
  gi: "get-item", gp: "get-itemproperty", ni: "new-item", sort: "sort-object", select: "select-object", where: "where-object",
  "?": "where-object", foreach: "foreach-object", "%": "foreach-object", measure: "measure-object", ft: "format-table",
  fl: "format-list", gm: "get-member", gcm: "get-command", ps: "get-process", gps: "get-process", kill: "stop-process",
  spps: "stop-process", iex: "invoke-expression", icm: "invoke-command", saps: "start-process", start: "start-process",
  ac: "add-content", clc: "clear-content", cls: "clear-host", clear: "clear-host", h: "get-history", history: "get-history",
  irm: "invoke-restmethod", iwr: "invoke-webrequest", man: "get-help", help: "get-help", diff: "compare-object",
  compare: "compare-object", tee: "tee-object", sleep: "start-sleep",
  // (The rest of the decision code's list, PS_CC_ALIASES in coder-psparse.mjs, so a rule on the cmdlet covers every short name
  // Coder knows: audit L-machine-19. A test keeps the two lists the same.)
  pushd: "push-location", popd: "pop-location", mkdir: "new-item", md: "new-item", ci: "copy-item", si: "set-item",
  rni: "rename-item", ren: "rename-item", sajb: "start-job", ipmo: "import-module", gsv: "get-service", gv: "get-variable",
  sv: "set-variable", ii: "invoke-item", iwmi: "invoke-wmimethod", icim: "invoke-cimmethod", nsn: "new-pssession",
  etsn: "enter-pssession", exsn: "exit-pssession", gsn: "get-pssession", rsn: "remove-pssession", fw: "format-wide",
  oh: "out-host", ogv: "out-gridview", epcsv: "export-csv", sp: "set-itemproperty", rp: "remove-itemproperty",
  cli: "clear-item", epal: "export-alias",
});
/** A command word as a rule sees it: its cmdlet's name for an alias, lowercase. */
export const psCanon = (w) => { const x = String(w || "").toLowerCase(); return PS_ALIASES[x] || x; };

/**
 * A COMMAND'S PARTS: split at |, ;, && and || and new lines, outside quotes ('…' with '' inside, "…" with ` escapes),
 * braces and parentheses (a script block or a sub-expression stays whole with its part).
 */
export function psParts(command) {
  const s = String(command ?? ""), out = [];
  let cur = "", q = "", depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      cur += ch;
      if (q === '"' && ch === "`" && i + 1 < s.length) { cur += s[++i]; continue; }
      if (ch === q) { if (q === "'" && s[i + 1] === "'") { cur += s[++i]; continue; } q = ""; }
      continue;
    }
    if (ch === "'" || ch === '"') { q = ch; cur += ch; continue; }
    if (ch === "`" && i + 1 < s.length) { cur += ch + s[++i]; continue; }
    if (ch === "{" || ch === "(") { depth++; cur += ch; continue; }
    if ((ch === "}" || ch === ")") && depth > 0) { depth--; cur += ch; continue; }
    if (depth === 0) {
      const two = s.slice(i, i + 2);
      if (two === "&&" || two === "||") { out.push(cur); cur = ""; i++; continue; }
      if (ch === "|" || ch === ";" || ch === "\n" || ch === "\r") { out.push(cur); cur = ""; continue; }
    }
    cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}
/**
 * EVERY PART OF A POWERSHELL COMMAND, those inside $( ), @( ) and { } too (Bash docs pass 8: a hook's `if`, such as Claude
 * Code's own example "PowerShell(Remove-Item *)", checks each command the input runs, as a Bash `if` does). Single-quoted text
 * is never looked into (PowerShell never expands it); double-quoted text is, as PowerShell runs a $( ) there.
 */
export function psAllParts(command) {
  const out = [];
  const walk = (text, depth) => {
    if (depth > 6 || out.length > 400) return;
    for (const part of psParts(text)) {
      out.push(part);
      const s = String(part);
      for (let i = 0; i < s.length; i++) {
        const opens = s[i] === "{" ? "{" : s[i] === "(" && (s[i - 1] === "$" || s[i - 1] === "@") ? "(" : "";
        if (!opens) { if (s[i] === "'") { const k = s.indexOf("'", i + 1); if (k < 0) break; i = k; } continue; }
        const shut = opens === "(" ? ")" : "}";
        let d = 0, j = i;
        for (; j < s.length; j++) {
          if (s[j] === "'") { const k = s.indexOf("'", j + 1); if (k < 0) { j = s.length; break; } j = k; continue; }
          if (s[j] === opens) d++;
          else if (s[j] === shut && --d === 0) break;
        }
        if (j >= s.length) break;
        walk(s.slice(i + 1, j), depth + 1);
        i = j;
      }
    }
  };
  walk(String(command || ""), 0);
  return out;
}
/** A part's first word, as typed. */
export const psFirst = (part) => (String(part || "").trim().match(/^[^\s]+/) || [""])[0];

// (What only reads is decided from PowerShell's own parse of a command: coder-psparse.mjs, Bash docs pass 7.)
/** A glob of a rule's command (`*` any text; a trailing " *" also matches the bare command), its first word canonicalized. */
function ruleRegex(spec) {
  // (The old prefix form `Remove-Item:*` is `Remove-Item *`, as for Bash rules: Bash docs pass 9, a deny rule written so
  // never matched, and `Remove-Item x.txt` ran.)
  const t = String(spec).trim().replace(/:\*$/, " *");
  const w = psFirst(t), rest = t.slice(w.length);
  const words = (w === "*" ? "*" : psCanon(w)) + rest;
  const tail = / \*$/.test(words);
  const core = tail ? words.slice(0, -2) : words;
  const re = core.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\S]*");
  return new RegExp("^" + re + (tail ? "(?:\\s[\\s\\S]*)?" : "") + "$", "i");
}
/** Whether a rule's command matches one part of a command (case-insensitive, aliases as their cmdlets). */
export function psRuleMatches(spec, part) {
  if (spec === null || spec === undefined || String(spec).trim() === "*") return true;
  const w = psFirst(part);
  return ruleRegex(spec).test(psCanon(w) + String(part).trim().slice(w.length));
}
/**
 * THE "DON'T ASK AGAIN" RULE FOR A POWERSHELL COMMAND (Claude Code's Le; live test 30, 2026-11-11: Coder offered
 * PowerShell(Write-Output *), a rule for every Write-Output, where Claude Code offers the command itself): the exact
 * text, trimmed, as a rule; none when the text has a `*` (a rule would read it as a wildcard) or a line break.
 */
export function psExactRule(text) {
  const raw = String(text ?? "");
  if (raw.includes("\n") || raw.includes("*")) return [];
  const t = raw.replace(/^[\s\u0085\u180e]+|[\s\u0085\u180e]+$/g, "");
  return t ? ["PowerShell(" + t + ")"] : [];
}

/** Claude Code's Start-Sleep check (its "standalone Start-Sleep N", "Start-Sleep N followed by: …"), with Coder's sleep message. */
export function psSleepWhat(command, min = 25) {
  const s = String(command ?? "").trim();
  const first = (s.split(/[;|&\r\n]/)[0] || "").trim();
  const m = /^(?:start-sleep|sleep)(?:\s+-s(?:econds)?)?\s+(\d+(?:\.\d*)?)\s*$/i.exec(first);
  if (!m) return "";
  const n = parseFloat(m[1]);
  if (!(n >= min)) return "";
  const rest = s.slice(first.length).replace(/^[\s;|&]+/, "");
  return rest ? "Start-Sleep " + n + " followed by: " + rest : "standalone Start-Sleep " + n;
}

/**
 * CLAUDE CODE'S LINE BEFORE A POWERSHELL COMMAND (2.1.323, its own, word for word): UTF-8 for files and pipes, and output as
 * plain text (Claude Code "captures error output without ANSI escape sequences"), none of it in restricted language mode.
 */
export const PS_PREAMBLE = "try { $PSDefaultParameterValues['Out-File:Encoding'] = 'utf8' } catch {}; if ($ExecutionContext.SessionState.LanguageMode -eq 'FullLanguage') { try { $OutputEncoding = [System.Text.UTF8Encoding]::new() } catch {}; if ($null -ne $PSStyle) { try { $PSStyle.OutputRendering = 'PlainText' } catch {} } }; ";
/**
 * ON WINDOWS, WHAT POWERSHELL PRINTS IS UTF-8 TOO (2026-12-05; Coder's own line, before the reference app's): both Windows
 * PowerShell 5.1 and PowerShell 7 write to a pipe in the console's old code page there, so a file named in another alphabet
 * came back as question marks. Coder reads every command's output as UTF-8.
 */
export const PS_WIN_OUTPUT = "try { [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false) } catch {}; ";
/**
 * A COMMAND THAT MUST OPEN ITS SCRIPT, so it gets no line before it (Claude Code 2.1.323 leaves its own out for these): `using`,
 * `param(`, an attribute such as `[CmdletBinding()]` (not a type like `[Math]::`), or a begin, process, end, clean or
 * dynamicparam block, after blank space, `;` and comments.
 */
export function psMustLead(command) {
  const e = String(command ?? "");
  let n = 0;
  for (;;) {
    while (n < e.length && /[\s;]/.test(e[n])) n++;
    if (e[n] === "#") { while (n < e.length && e[n] !== "\n") n++; continue; }
    if (e.startsWith("<#", n)) { const end = e.indexOf("#>", n + 2); n = end === -1 ? e.length : end + 2; continue; }
    break;
  }
  const r = e.slice(n);
  return /^using\s+(namespace|module|assembly)\b/i.test(r) || /^param\s*\(/i.test(r) || /^(begin|process|end|clean|dynamicparam)\s*\{/i.test(r) || (/^\[\w/.test(r) && !/^\[[\w.]+\]::/.test(r));
}
/**
 * THE SCRIPT A COMMAND RUNS IN: Claude Code's line, the command, then its folder saved for the next command ("Working directory
 * persists between commands") and its exit code: a program's own, else 1 when the last step failed (Claude Code: "the cmdlet
 * failure still causes this tool to report exit 1"). It ends as Claude Code 2.1.323's does, with `$host.SetShouldExit` (`exit`
 * only in restricted language mode): an `exit` stopped PowerShell before it had printed a table (live test, 2026-11-13: Coder's
 * `Get-ChildItem` gave "(PowerShell completed with no output)", and `| Out-String` only the "Directory:" heading).
 */
export function psScript(command, { windows = false } = {}) {
  const c = String(command ?? "");
  return [
    (psMustLead(c) ? "" : (windows ? PS_WIN_OUTPUT : "") + PS_PREAMBLE) + c,
    "$__coderOk = $?",
    "$__coderCode = if (-not $__coderOk) { if ($LASTEXITCODE -is [int] -and $LASTEXITCODE -ne 0) { $LASTEXITCODE } else { 1 } } else { 0 }",
    // (On Windows through .NET, which writes UTF-8 in both editions: Windows PowerShell 5.1's Set-Content writes the old
    // code page, and a folder named in another alphabet was lost.)
    windows ? "if ($env:CODER_PS_CWD) { try { [System.IO.File]::WriteAllText($env:CODER_PS_CWD, (Get-Location).ProviderPath) } catch {} }" : "if ($env:CODER_PS_CWD) { try { (Get-Location).ProviderPath | Set-Content -NoNewline -LiteralPath $env:CODER_PS_CWD } catch {} }",
    "if ($ExecutionContext.SessionState.LanguageMode -eq 'FullLanguage') { $host.SetShouldExit($__coderCode) } else { exit $__coderCode }",
  ].join("\n");
}
/** A text as one word for Coder's shell (bash, zsh or sh): in single quotes, each ' inside as '\''. */
export const psShellWord = (s) => "'" + String(s ?? "").replace(/'/g, "'\\''") + "'";
/**
 * HOW PWSH STARTS, as Claude Code 2.1.323 starts it for its PowerShell tool and for a PowerShell hook: no profile,
 * non-interactive, "-ExecutionPolicy Bypass" unless CODER_POWERSHELL_RESPECT_EXECUTION_POLICY, then `-Command` and the script.
 * (Coder gave the script as -EncodedCommand, which Claude Code uses only inside its sandbox; with it, pwsh wrote its errors
 * as CLIXML, `#< CLIXML <Objs Version="1.1.0.1" …><S S="Error">…`: live test, 2026-11-13.)
 */
export function pwshRun(script, { bypass = true, exe = "" } = {}) {
  // (`exe`: the pwsh that was found, by its full path, when it is not the plain `pwsh` on PATH: Homebrew's on a Mac. 2026-12-05.)
  return (exe && exe !== "pwsh" ? psShellWord(exe) : "pwsh") + " -NoProfile -NonInteractive" + (bypass ? " -ExecutionPolicy Bypass" : "") + " -Command " + psShellWord(script);
}
/**
 * A WIDTH FOR PWSH'S TABLES (live test, 2026-11-13). With no terminal, pwsh takes its width from the description of the
 * terminal type in TERM. Coder's machine says TERM=linux (so does Claude Code's own cloud machine), whose description has no
 * width: pwsh's width was -1, and `Get-ChildItem` printed only its "Directory:" line. xterm-256color's (Claude Code's in a usual
 * terminal) gives 80 columns, and the table prints. Only when TERM is linux, dumb or not set (bash calls an unset TERM dumb
 * without passing it on); the owner's own TERM is kept.
 */
export const PS_TERM = "case \"${TERM:-}\" in ''|linux|dumb) export TERM=xterm-256color;; esac; ";
/**
 * THE POWERSHELL TOOL'S VARIABLES, Claude Code 2.1.323's for its PowerShell commands: NO_COLOR=1 unless it is set or FORCE_COLOR
 * is; PYTHONIOENCODING=utf-8:surrogateescape unless it is set.
 */
export const PS_TOOL_ENV = "[ -n \"${PYTHONIOENCODING+x}\" ] || export PYTHONIOENCODING=utf-8:surrogateescape; [ -n \"${NO_COLOR+x}\" ] || [ -n \"${FORCE_COLOR+x}\" ] || export NO_COLOR=1; ";
/**
 * THE SHELL COMMAND THAT RUNS IT (in Coder's own shell, so its folder, timeouts, background and output work as a bash command's):
 * in a subshell of its own (its variables go no further), pwsh started as Claude Code starts it, stdin from /dev/null; then the
 * shell moves to where it ended.
 */
export function psCommand(command, { bypass = true, exe = "" } = {}) {
  return "export CODER_PS_CWD=\"$(mktemp \"${TMPDIR:-/tmp}/coder-ps-cwd.XXXXXX\" 2>/dev/null || echo /tmp/coder-ps-cwd-$$)\"; (" + PS_TERM + PS_TOOL_ENV + "exec " + pwshRun(psScript(command), { bypass, exe }) +
    " </dev/null); __coderPs=$?; __coderTo=\"$(cat \"$CODER_PS_CWD\" 2>/dev/null)\"; rm -f \"$CODER_PS_CWD\"; unset CODER_PS_CWD; " +
    "if [ -n \"$__coderTo\" ] && [ -d \"$__coderTo\" ]; then cd \"$__coderTo\"; fi; (exit $__coderPs)";
}

/**
 * Claude Code's PowerShell tool description (2.1.322, PowerShell 7+), with Coder's tool names and timeouts. (Its line break
 * before `<example>`, its background line and its `Start-Sleep` lines as Claude Code 2.1.325's raw program has them in a cloud
 * session, where a background command is kept after the answer and its end is told, with the background time limit's sentence
 * (`bgDefaultMs`, `bgMaxMs`: the environment's, as bash's description says them). 2026-11-14, round 3.)
 */
/**
 * THE EDITION'S OWN PART OF THE DESCRIPTION (2026-12-05; the reference app: "Improved PowerShell tool prompt with
 * version-appropriate syntax guidance (5.1 vs 7+)"): PowerShell 7 ("core"), Windows PowerShell 5.1 ("desktop": no `&&`, no
 * ternary, UTF-16 files by default), or neither known ("unknown"), where the model is told to write for 5.1.
 */
export function psEditionText(edition) {
  if (edition === "desktop") return "PowerShell edition: Windows PowerShell 5.1 (powershell.exe)\n   - Pipeline chain operators `&&` and `||` are NOT available \u2014 they cause a parser error. To run B only if A succeeds: `A; if ($?) { B }`. To chain unconditionally: `A; B`.\n   - Ternary (`?:`), null-coalescing (`??`), and null-conditional (`?.`) operators are NOT available. Use `if/else` and explicit `$null -eq` checks instead.\n   - Avoid `2>&1` on native executables. In 5.1, redirecting a native command's stderr inside PowerShell wraps each line in an ErrorRecord (NativeCommandError) and sets `$?` to `$false` even when the exe returned exit code 0. stderr is already captured for you \u2014 don't redirect it.\n   - Default file encoding is UTF-16 LE (with BOM). When writing files other tools will read, pass `-Encoding utf8` to `Out-File`/`Set-Content`.\n   - `ConvertFrom-Json` returns a PSCustomObject, not a hashtable. `-AsHashtable` is not available.\n\n";
  if (edition === "unknown") return "PowerShell edition: unknown \u2014 assume Windows PowerShell 5.1 for compatibility\n   - Do NOT use `&&`, `||`, ternary `?:`, null-coalescing `??`, or null-conditional `?.`. These are PowerShell 7+ only and parser-error on 5.1.\n   - To chain commands conditionally: `A; if ($?) { B }`. Unconditionally: `A; B`.\n\n";
  return "PowerShell edition: PowerShell 7+ (pwsh)\n   - Pipeline chain operators `&&` and `||` ARE available and work like bash. Prefer `cmd1 && cmd2` over `cmd1; cmd2` when cmd2 should only run if cmd1 succeeds.\n   - Ternary (`$cond ? $a : $b`), null-coalescing (`??`), and null-conditional (`?.`) operators are available.\n   - Default file encoding is UTF-8 without BOM.\n\n";
}
/**
 * (`edition`: psEditionText. `local`: a chat on the person's own computer, where a background command has no time limit and
 * there are no glob and grep tools to name: 2026-12-05, gaps P20 and P28.)
 */
export function psDescription({ defaultMs = 120000, maxMs = 600000, outMax = 30000, background = true, bgDefaultMs = 1800000, bgMaxMs = 7200000, edition = "core", local = false } = {}) {
  const bgDef = Number(bgDefaultMs) > 0 ? Math.round(Number(bgDefaultMs)) : 1800000;
  const bgMax = Number(bgMaxMs) > 7200000 ? Math.round(Number(bgMaxMs)) : 7200000;
  return "Executes a given PowerShell command with optional timeout. Working directory persists between commands; shell state (variables, functions) does not.\n\n" +
    "IMPORTANT: This tool is for terminal operations via PowerShell: git, npm, docker, and PS cmdlets. DO NOT use it for file operations (reading, writing, editing, searching, finding files) - use the specialized tools for this instead.\n\n" +
    psEditionText(edition) +
    "Before executing the command, please follow these steps:\n\n1. Directory Verification:\n   - If the command will create new directories or files, first use `Get-ChildItem` (or `ls`) to verify the parent directory exists and is the correct location\n\n2. Command Execution:\n   - Always quote file paths that contain spaces with double quotes\n   - Capture the output of the command.\n\n" +
    "PowerShell Syntax Notes:\n   - Variables use $ prefix: $myVar = \"value\"\n   - Escape character is backtick (`), not backslash\n   - Use Verb-Noun cmdlet naming: Get-ChildItem, Set-Location, New-Item, Remove-Item\n   - Common aliases: ls (Get-ChildItem), cd (Set-Location), cat (Get-Content), rm (Remove-Item)\n   - Pipe operator | works similarly to bash but passes objects, not text\n   - Use Select-Object, Where-Object, ForEach-Object for filtering and transformation\n   - String interpolation: \"Hello $name\" or \"Hello $($obj.Property)\"\n   - Registry access uses PSDrive prefixes: `HKLM:\\SOFTWARE\\...`, `HKCU:\\...` \u2014 NOT raw `HKEY_LOCAL_MACHINE\\...`\n   - Environment variables: read with `$env:NAME`, set with `$env:NAME = \"value\"` (NOT `Set-Variable` or bash `export`)\n   - Call native exe with spaces in path via call operator: `& \"C:\\Program Files\\App\\app.exe\" arg1 arg2`\n\n" +
    "Unix commands that DO NOT exist in PowerShell \u2014 use the equivalent instead:\n   - head / tail \u2192 `Get-Content file -TotalCount N` / `-Tail N`; piped: `| Select-Object -First N` / `-Last N`\n   - which \u2192 `(Get-Command name).Source`\n   - touch \u2192 `if (-not (Test-Path path)) { New-Item -ItemType File path }` (NEVER use `New-Item -Force` on a file \u2014 it truncates existing content)\n   - wc -l \u2192 `(Get-Content file | Measure-Object -Line).Lines`\n   - mkdir -p \u2192 `New-Item -ItemType Directory -Force path` (`-p` is not a PowerShell flag)\n   - rm -rf \u2192 `Remove-Item -Recurse -Force path`\n   - ln -s \u2192 `New-Item -ItemType SymbolicLink -Path link -Target target`\n   - chmod / chown \u2192 not applicable on Windows; use `icacls` only if ACL changes are required\n   - 2>/dev/null \u2192 `2>$null` (but stderr is captured for you \u2014 usually unnecessary)\n   - VAR=x cmd \u2192 `$env:VAR = 'x'; cmd` (PowerShell has no inline env-var prefix)\n   - Bash control flow (`if [ -f x ]`, `for x in *`, backtick ``cmd`` substitution) is a parser error \u2014 use `if (Test-Path x)`, `foreach ($x in ...)`, `$(cmd)`\n\n" +
    "Exit-code note: `-ErrorAction SilentlyContinue` suppresses error OUTPUT but the cmdlet failure still causes this tool to report exit 1. To make a cmdlet failure truly non-fatal, promote it to terminating and swallow it: `try { Cmdlet ... -ErrorAction Stop } catch {}` (without `-ErrorAction Stop`, non-terminating errors skip the `catch` and still exit 1).\n\n" +
    "Interactive and blocking commands (this tool runs with -NonInteractive and stdin attached to the null device — console prompts read EOF or error immediately; GUI prompts can still block until timeout):\n   - NEVER use `Read-Host`, `Get-Credential`, `Out-GridView`, `$Host.UI.PromptForChoice`, or `pause`\n   - Destructive cmdlets (`Remove-Item`, `Stop-Process`, `Clear-Content`, etc.) may prompt for confirmation. Add `-Confirm:$false` when you intend the action to proceed. Use `-Force` for read-only/hidden items.\n   - Never use `git rebase -i`, `git add -i`, or other commands that open an interactive editor\n\n" +
    "Passing multiline strings (commit messages, file content) to native executables:\n   - Use a single-quoted here-string so PowerShell does not expand `$` or backticks inside. The closing `'@` MUST be at column 0 (no leading whitespace) on its own line — indenting it is a parse error:\n<example>\ngit commit -m @'\nCommit message here.\nSecond line with $literal dollar signs.\n'@\n</example>\n   - Use `@'...'@` (single-quoted, literal) not `@\"...\"@` (double-quoted, interpolated) unless you need variable expansion\n   - For arguments containing `-`, `@`, or other characters PowerShell parses as operators, use the stop-parsing token: `git log --% --format=%H`\n\n" +
    "Usage notes:\n  - The command argument is required.\n  - You can specify an optional timeout in milliseconds (up to " + maxMs + "ms / " + maxMs / 60000 + " minutes for a foreground command). If not specified, commands will timeout after " + defaultMs + "ms (" + defaultMs / 60000 + " minutes).\n  - It is very helpful if you write a clear, concise description of what this command does.\n  - If the output exceeds " + outMax + " characters, output will be truncated before being returned to you.\n" +
    (background ? "  - You can use the `run_in_background` parameter to run the command in the background. Only use this if you don't need the result immediately and are OK being notified when the command completes later. You do not need to check the output right away - you'll be notified when it finishes. " + (local ? "On the owner's computer a background command has no time limit, and `timeout` is not used with `run_in_background`." : "With `run_in_background` the timeout is instead how long the command may run in the background (default " + bgDef + "ms / " + Math.round(bgDef / 60000) + " minutes, max " + bgMax + "ms / " + Math.round(bgMax / 3600000) + " hours); at that limit it is stopped and you are notified.") + "\n" : "") +
    "  - Avoid using PowerShell to run commands that have dedicated tools, unless explicitly instructed:\n" + (local ? "" : "    - File search: Use glob (NOT Get-ChildItem -Recurse)\n    - Content search: Use grep (NOT Select-String)\n") + "    - Read files: Use read (NOT Get-Content)\n    - Edit files: Use edit\n    - Write files: Use write (NOT Set-Content/Out-File)\n    - Communication: Output text directly (NOT Write-Output/Write-Host)\n" +
    "  - When issuing multiple commands:\n    - If the commands are independent and can run in parallel, make multiple powershell tool calls in a single message.\n    - If the commands depend on each other and must run sequentially, chain them in a single powershell call (see edition-specific chaining syntax above).\n    - Use `;` only when you need to run commands sequentially but don't care if earlier commands fail.\n    - DO NOT use newlines to separate commands (newlines are ok in quoted strings and here-strings)\n" +
    "  - Do NOT prefix commands with `cd` or `Set-Location` -- the working directory is already set to the correct project directory automatically.\n" +
    (background ? "  - Avoid unnecessary `Start-Sleep` commands:\n    - Do not sleep between commands that can run immediately \u2014 just run them.\n    - If your command is long running and you would like to be notified when it finishes \u2014 simply run your command using `run_in_background`. There is no need to sleep in this case.\n    - Do not retry failing commands in a sleep loop \u2014 diagnose the root cause or consider an alternative approach.\n    - If waiting for a background task you started with `run_in_background`, you will be notified when it completes \u2014 do not poll.\n    - If you must poll an external process, use a check command rather than sleeping first.\n    - If you must sleep, keep the duration short to avoid blocking the owner.\n" : "") +
    "  - For git commands:\n    - Prefer to create a new commit rather than amending an existing commit.\n    - Before running destructive operations (e.g., git reset --hard, git push --force, git checkout --), consider whether there is a safer alternative that achieves the same goal. Only use destructive operations when they are truly the best approach.\n    - Never skip hooks (--no-verify) or bypass signing (--no-gpg-sign, -c commit.gpgsign=false) unless the user has explicitly asked for it. If a hook fails, investigate and fix the underlying issue.";
}
