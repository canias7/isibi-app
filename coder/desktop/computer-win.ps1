# COMPUTER CONTROL ON WINDOWS (owner, 2026-12-17; computer-native.js keeps this running while computer control is used).
# In: one line of JSON per step on stdin, { id, op, ... } with physical pixels. Out: one line of JSON per step,
# { id, ok, value } or { id, ok: false, error }. Mouse and keys: SendInput. Typing: the clipboard and ctrl+v (TypeText). Which app is where: the window under a point and
# its process. The buttons list: UI Automation on the window in front. Nothing is kept between steps; nothing is logged.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class GfInput {
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public int mouseData; public uint dwFlags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] public struct INPUTU { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public INPUTU u; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] public static extern IntPtr GetTopWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);
  public static void Mouse(uint flags, int data) { var i = new INPUT[1]; i[0].type = 0; i[0].u.mi.dwFlags = flags; i[0].u.mi.mouseData = data; SendInput(1, i, Marshal.SizeOf(typeof(INPUT))); }
  public static void Key(ushort vk, bool up) { var i = new INPUT[1]; i[0].type = 1; i[0].u.ki.wVk = vk; i[0].u.ki.dwFlags = (uint)(up ? 2 : 0) | (uint)(IsExtended(vk) ? 1 : 0); SendInput(1, i, Marshal.SizeOf(typeof(INPUT))); }
  public static void Char(char c) { var i = new INPUT[2]; i[0].type = 1; i[0].u.ki.wScan = c; i[0].u.ki.dwFlags = 4; i[1].type = 1; i[1].u.ki.wScan = c; i[1].u.ki.dwFlags = 4 | 2; SendInput(2, i, Marshal.SizeOf(typeof(INPUT))); }
  static bool IsExtended(ushort vk) { return (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E || vk == 0x5B; }
  public static bool Cloaked(IntPtr h) { int v; return DwmGetWindowAttribute(h, 14, out v, 4) == 0 && v != 0; }
}
'@
# THE BUTTONS LIST through Windows' own UI Automation (its COM side, as Inspect and Narrator use). .NET's managed copy, tried first
# (2026-12-17), saw a real Windows machine's Notepad as two blank panes, no text area and no menu; the COM side sees them.
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
namespace GfUia {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [ComImport, Guid("d22108aa-8ac5-49a5-837b-37bbb3d7591e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IEl {
    void s0(); void s1(); void s2(); void s3(); void s4(); void s5(); void s6(); void s7(); void s8(); void s9(); void s10(); void s11(); void s12(); void s13(); void s14(); void s15(); void s16();
    int CurrentProcessId { get; }
    int CurrentControlType { get; }
    void s19();
    string CurrentName { [return: MarshalAs(UnmanagedType.BStr)] get; }
    void s21(); void s22(); void s23(); void s24(); void s25(); void s26();
    string CurrentClassName { [return: MarshalAs(UnmanagedType.BStr)] get; }
    void s28(); void s29(); void s30(); void s31();
    int CurrentIsPassword { get; }
    void s33(); void s34();
    int CurrentIsOffscreen { get; }
    void s36(); void s37(); void s38(); void s39();
    RECT CurrentBoundingRectangle { get; }
  }
  [ComImport, Guid("4042c624-389c-4afc-a630-9df854a541fc"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IWalker { void s0(); IEl GetFirstChildElement(IEl e); void s2(); IEl GetNextSiblingElement(IEl e); }
  [ComImport, Guid("30cbe57d-d9d0-452a-ab13-7ac5ac4825ee"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IUia { void s0(); void s1(); void s2(); IEl ElementFromHandle(IntPtr h); void s4(); void s5(); void s6(); void s7(); void s8(); void s9(); void s10(); IWalker ControlViewWalker { get; } }
  public class Item { public int Type; public string Name; public int X; public int Y; public int W; public int H; }
  public static class Uia {
    static IUia uia;
    // The controls on the window, breadth first, at most maxOut kept of maxSeen looked at, maxDepth deep. Kept: the types in keep,
    // on screen, at least 2x2, not a password field, and not a nameless text (type 50020).
    public static List<Item> List(IntPtr h, int[] keep, int maxOut, int maxSeen, int maxDepth) {
      if (uia == null) uia = (IUia)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("ff48dba4-60ef-4201-aa87-54103eef594e")));
      var walker = uia.ControlViewWalker;
      var want = new HashSet<int>(keep);
      var outp = new List<Item>();
      var q = new Queue<KeyValuePair<IEl, int>>();
      q.Enqueue(new KeyValuePair<IEl, int>(uia.ElementFromHandle(h), 0));
      int seen = 0;
      while (q.Count > 0 && outp.Count < maxOut && seen < maxSeen) {
        var kv = q.Dequeue(); var e = kv.Key; seen++;
        try {
          int t = e.CurrentControlType;
          if (want.Contains(t)) {
            var r = e.CurrentBoundingRectangle;
            int w = r.Right - r.Left, hh = r.Bottom - r.Top;
            string n = e.CurrentName ?? "";
            if (w >= 2 && hh >= 2 && e.CurrentIsOffscreen == 0 && e.CurrentIsPassword == 0 && !(t == 50020 && n.Length == 0))
              outp.Add(new Item { Type = t, Name = n.Length > 80 ? n.Substring(0, 80) : n, X = r.Left, Y = r.Top, W = w, H = hh });
          }
        } catch { }
        if (kv.Value < maxDepth) {
          try { var c = walker.GetFirstChildElement(e); int g = 0; while (c != null && g++ < 1000) { q.Enqueue(new KeyValuePair<IEl, int>(c, kv.Value + 1)); c = walker.GetNextSiblingElement(c); } } catch { }
        }
      }
      return outp;
    }
  }
}
'@
try { [void][GfInput]::SetProcessDpiAwarenessContext([IntPtr](-4)) } catch { }

$VK = @{ 'return' = 0x0D; 'tab' = 0x09; 'space' = 0x20; 'backspace' = 0x08; 'escape' = 0x1B; 'delete' = 0x2E; 'insert' = 0x2D; 'left' = 0x25; 'up' = 0x26; 'right' = 0x27; 'down' = 0x28; 'home' = 0x24; 'end' = 0x23; 'pageup' = 0x21; 'pagedown' = 0x22 }
1..20 | ForEach-Object { $VK["f$_"] = 0x6F + $_ }
$MODVK = @{ 'ctrl' = 0x11; 'shift' = 0x10; 'alt' = 0x12; 'cmd' = 0x5B }
$ROLEID = @{ 50000 = 'button'; 50004 = 'text field'; 50002 = 'checkbox'; 50013 = 'radio button'; 50003 = 'combo box'; 50005 = 'link'; 50011 = 'menu item'; 50019 = 'tab'; 50007 = 'list item'; 50024 = 'tree item'; 50015 = 'slider'; 50031 = 'button'; 50029 = 'cell'; 50030 = 'document'; 50020 = 'text' }
$ROLES = @{ 'ControlType.Button' = 'button'; 'ControlType.Edit' = 'text field'; 'ControlType.CheckBox' = 'checkbox'; 'ControlType.RadioButton' = 'radio button'; 'ControlType.ComboBox' = 'combo box'; 'ControlType.Hyperlink' = 'link'; 'ControlType.MenuItem' = 'menu item'; 'ControlType.TabItem' = 'tab'; 'ControlType.ListItem' = 'list item'; 'ControlType.TreeItem' = 'tree item'; 'ControlType.Slider' = 'slider'; 'ControlType.SplitButton' = 'button'; 'ControlType.DataItem' = 'cell'; 'ControlType.Document' = 'document'; 'ControlType.Text' = 'text' }

function AppOf([IntPtr]$h) {
  $procId = [uint32]0
  [void][GfInput]::GetWindowThreadProcessId($h, [ref]$procId)
  $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
  $desc = ''
  try { $desc = $p.MainModule.FileVersionInfo.FileDescription } catch { }
  $sb = New-Object System.Text.StringBuilder 256
  [void][GfInput]::GetWindowText($h, $sb, 256)
  return @{ name = $(if ($desc) { $desc } else { $p.ProcessName }); process = $p.ProcessName; pid = [int]$procId; title = $sb.ToString() }
}
function Windows() {
  $out = @()
  $h = [GfInput]::GetTopWindow([IntPtr]::Zero)
  $n = 0
  while ($h -ne [IntPtr]::Zero -and $n -lt 400) {
    $n++
    if ([GfInput]::IsWindowVisible($h) -and -not [GfInput]::IsIconic($h) -and -not [GfInput]::Cloaked($h)) {
      $r = New-Object GfInput+RECT
      [void][GfInput]::GetWindowRect($h, [ref]$r)
      $w = $r.Right - $r.Left; $hh = $r.Bottom - $r.Top
      if ($w -ge 4 -and $hh -ge 4) { $a = AppOf $h; $out += @{ name = $a.name; process = $a.process; pid = $a.pid; title = $a.title; x = $r.Left; y = $r.Top; width = $w; height = $hh } }
    }
    $h = [GfInput]::GetWindow($h, 2)
  }
  return ,$out
}
function MoveTo($x, $y) { [void][GfInput]::SetCursorPos([int]$x, [int]$y); Start-Sleep -Milliseconds 30 }
function Mods($mods, [bool]$up) { $list = @($mods); if ($up) { [array]::Reverse($list) }; foreach ($m in $list) { if ($MODVK.ContainsKey($m)) { [GfInput]::Key([uint16]$MODVK[$m], $up) } } }
function VkOf([string]$k) {
  if ($VK.ContainsKey($k)) { return [uint16]$VK[$k] }
  if ($k.Length -eq 1) { $c = [char]::ToUpper($k[0]); if (($c -ge 'A' -and $c -le 'Z') -or ($c -ge '0' -and $c -le '9')) { return [uint16][int]$c } }
  return [uint16]0
}
# TYPING (2026-12-18): by paste, not key by key, as on the Mac (where keystrokes were changed by the system's text
# substitutions). Save the person's clipboard (every format it holds, as data; its text as a second copy), put the text on it,
# ctrl+v, wait until the focused field shows it (or about a second), put the person's clipboard back unless something else was
# copied in between. Key by key (SendInput's Unicode characters) only when the clipboard can't be used, or the focused field could
# be read and didn't change (a field that refuses paste). Then the focused field is read back through UI Automation (its
# ValuePattern, else its TextPattern; never a password field), so the chat can tell the model what it now shows.
function TypeKeys([string]$t) { foreach ($c in $t.ToCharArray()) { if ($c -eq "`n") { [GfInput]::Key(0x0D, $false); [GfInput]::Key(0x0D, $true) } elseif ($c -ne "`r") { [GfInput]::Char($c) } } }
function Combo([uint16]$mod, [uint16]$vk) { [GfInput]::Key($mod, $false); [GfInput]::Key($vk, $false); [GfInput]::Key($vk, $true); [GfInput]::Key($mod, $true) }
function FieldValue() {
  try {
    $el = [System.Windows.Automation.AutomationElement]::FocusedElement
    if ($el -eq $null -or $el.Current.IsPassword) { return $null }
    $vp = $null
    if ($el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vp)) { $v = [string]$vp.Current.Value; if ($v.Length -gt 20000) { $v = $v.Substring(0, 20000) }; return $v }
    $tp = $null
    if ($el.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern, [ref]$tp)) { return [string]$tp.DocumentRange.GetText(20000) }
  } catch { }
  return $null
}
function ClipSave() {
  $s = @{ data = $null; text = $null }
  try {
    $d = [System.Windows.Forms.Clipboard]::GetDataObject()
    if ($d -ne $null) {
      if ($d.GetDataPresent([System.Windows.Forms.DataFormats]::UnicodeText)) { $s.text = [string]$d.GetData([System.Windows.Forms.DataFormats]::UnicodeText) }
      $copy = New-Object System.Windows.Forms.DataObject
      $n = 0
      foreach ($f in $d.GetFormats($false)) { try { $v = $d.GetData($f, $false); if ($v -ne $null) { $copy.SetData($f, $false, $v); $n++ } } catch { } }
      if ($n -gt 0) { $s.data = $copy }
    }
  } catch { }
  return $s
}
function ClipRestore($s) {
  if ($s.data -ne $null) { try { [System.Windows.Forms.Clipboard]::SetDataObject($s.data, $true, 5, 60); return } catch { } }
  if ($s.text -ne $null) { try { [System.Windows.Forms.Clipboard]::SetDataObject($s.text, $true, 5, 60); return } catch { } }
  try { [System.Windows.Forms.Clipboard]::Clear() } catch { }
}
function TypeText($q) {
  $t = ([string]$q.text) -replace "`r`n", "`n" -replace "`r", "`n"
  if ($q.clear) { Combo 0x11 0x41; Start-Sleep -Milliseconds 80; [GfInput]::Key(0x2E, $false); [GfInput]::Key(0x2E, $true); Start-Sleep -Milliseconds 100 }
  if (-not $t) { return @{ method = 'none'; field = (FieldValue) } }
  $before = FieldValue; $method = 'paste'; $saved = $null; $ours = [uint32]0
  try {
    $saved = ClipSave
    [System.Windows.Forms.Clipboard]::SetDataObject(($t -replace "`n", "`r`n"), $true, 5, 60)
    $ours = [GfInput]::GetClipboardSequenceNumber()
  } catch { $method = 'keys' }
  $after = $before
  try {
    if ($method -eq 'paste') {
      Combo 0x11 0x56
      Start-Sleep -Milliseconds 250
      for ($i = 0; $i -lt 6; $i++) { $after = FieldValue; if ($after -eq $null -or $after -cne $before) { break }; Start-Sleep -Milliseconds 120 }
    }
  } finally {
    # (The person's clipboard back, unless something else was copied meanwhile; also when ctrl+v itself failed.)
    if ($saved -ne $null -and ($ours -eq 0 -or [GfInput]::GetClipboardSequenceNumber() -eq $ours)) { ClipRestore $saved }
  }
  if ($method -eq 'paste' -and $before -ne $null -and $after -ne $null -and $after -ceq $before -and -not ($after -replace "`r`n", "`n" -replace "`r", "`n").Contains($t)) { $method = 'keys' }
  if ($method -eq 'keys') { TypeKeys $t; Start-Sleep -Milliseconds 200; $after = FieldValue }
  return @{ method = $method; field = $after }
}
function Step($q) {
  switch ($q.op) {
    'frontApp' { return AppOf ([GfInput]::GetForegroundWindow()) }
    'windows' { return Windows }
    'appAt' { $p = New-Object GfInput+POINT; $p.X = [int]$q.x; $p.Y = [int]$q.y; $h = [GfInput]::GetAncestor([GfInput]::WindowFromPoint($p), 2); return AppOf $h }
    'click' {
      MoveTo $q.x $q.y
      $down = if ($q.button -eq 'right') { 0x0008 } else { 0x0002 }; $upf = if ($q.button -eq 'right') { 0x0010 } else { 0x0004 }
      Mods $q.mods $false
      for ($i = 0; $i -lt [Math]::Max(1, [Math]::Min(3, [int]$q.count)); $i++) { [GfInput]::Mouse($down, 0); [GfInput]::Mouse($upf, 0); Start-Sleep -Milliseconds 40 }
      Mods $q.mods $true
      return $true
    }
    'drag' {
      MoveTo $q.x $q.y; [GfInput]::Mouse(0x0002, 0); Start-Sleep -Milliseconds 80
      for ($i = 1; $i -le 12; $i++) { MoveTo ($q.x + ($q.x2 - $q.x) * $i / 12) ($q.y + ($q.y2 - $q.y) * $i / 12) }
      [GfInput]::Mouse(0x0004, 0); return $true
    }
    'scroll' {
      MoveTo $q.x $q.y
      if ($q.dy) { [GfInput]::Mouse(0x0800, [int](-120 * $q.dy)) }
      if ($q.dx) { [GfInput]::Mouse(0x01000, [int](120 * $q.dx)) }
      return $true
    }
    'key' {
      $vk = VkOf ([string]$q.key)
      for ($i = 0; $i -lt [Math]::Max(1, [Math]::Min(20, [int]$q.repeat)); $i++) {
        Mods $q.mods $false
        if ($vk -ne 0) { [GfInput]::Key($vk, $false); [GfInput]::Key($vk, $true) } else { foreach ($c in ([string]$q.key).ToCharArray()) { [GfInput]::Char($c) } }
        Mods $q.mods $true
      }
      return $true
    }
    'type' { return TypeText $q }
    'activate' {
      # (A running app brought to the front by its pid, 2026-12-19: its top visible window made the foreground window, never
      # opened again by a name. Windows lets a background process do it while attached to the foreground window's input.)
      $target = [uint32]$q.pid
      if ($target -eq 0) { throw "no app given" }
      $h = [GfInput]::GetTopWindow([IntPtr]::Zero); $win = [IntPtr]::Zero; $n = 0
      while ($h -ne [IntPtr]::Zero -and $n -lt 1000) {
        $n++
        $procId = [uint32]0; [void][GfInput]::GetWindowThreadProcessId($h, [ref]$procId)
        if ($procId -eq $target -and [GfInput]::IsWindowVisible($h) -and -not [GfInput]::Cloaked($h)) { $r = New-Object GfInput+RECT; [void][GfInput]::GetWindowRect($h, [ref]$r); if (($r.Right - $r.Left) -ge 40 -and ($r.Bottom - $r.Top) -ge 40) { $win = $h; break } }
        $h = [GfInput]::GetWindow($h, 2)
      }
      if ($win -eq [IntPtr]::Zero) { throw "that app has no window open" }
      if ([GfInput]::IsIconic($win)) { [void][GfInput]::ShowWindow($win, 9) }
      $fg = [GfInput]::GetForegroundWindow(); $fgPid = [uint32]0
      $fgThread = [GfInput]::GetWindowThreadProcessId($fg, [ref]$fgPid); $me = [GfInput]::GetCurrentThreadId()
      $attached = $false
      if ($fgThread -ne 0 -and $fgThread -ne $me) { $attached = [GfInput]::AttachThreadInput($me, $fgThread, $true) }
      try { [void][GfInput]::BringWindowToTop($win); [void][GfInput]::SetForegroundWindow($win) } finally { if ($attached) { [void][GfInput]::AttachThreadInput($me, $fgThread, $false) } }
      return $true
    }
    'openApp' {
      $name = [string]$q.name
      # (An installed app's name only, 2026-12-19: never a path, a file or a web address. computer.js checks it first.)
      if ($name -match '[\\/:]' -or $name -match '[*?\[\]]') { throw "give an app's name, not a path or an address" }
      try { Start-Process -FilePath $name -ErrorAction Stop; return $true } catch { }
      $dirs = @("$env:ProgramData\Microsoft\Windows\Start Menu\Programs", "$env:APPDATA\Microsoft\Windows\Start Menu\Programs")
      $lnk = Get-ChildItem -Path $dirs -Filter '*.lnk' -Recurse -ErrorAction SilentlyContinue | Where-Object { $_.BaseName -like "*$name*" } | Select-Object -First 1
      if ($lnk) { Start-Process -FilePath $lnk.FullName; return $true }
      throw "no app called $name on this computer"
    }
    'hideApp' {
      # (An app opened that turned out to be on the blocked list, audit 2026-12-18: its window in front is minimized.)
      $fg = [GfInput]::GetForegroundWindow(); $procId = [uint32]0; [void][GfInput]::GetWindowThreadProcessId($fg, [ref]$procId)
      if ($procId -ne [uint32]$q.pid) { return $false }
      [void][GfInput]::ShowWindow($fg, 6); return $true
    }
    'elements' {
      $fg = [GfInput]::GetForegroundWindow()
      try {
        $list = [GfUia.Uia]::List($fg, [int[]]@($ROLEID.Keys), 300, 3000, 14)
        # (Chrome and Electron apps build their page's list only once something asks for it, so the first walk finds next to
        # nothing: GitHub's real Windows, 2026-12-18, 0 items in an Electron app, then 237 a moment later. One more walk then.)
        if ($list.Count -lt 3) { Start-Sleep -Milliseconds 600; $again = [GfUia.Uia]::List($fg, [int[]]@($ROLEID.Keys), 300, 3000, 14); if ($again.Count -gt $list.Count) { $list = $again } }
        $els = @($list | ForEach-Object { @{ role = $ROLEID[$_.Type]; name = $_.Name; x = $_.X; y = $_.Y; width = $_.W; height = $_.H } })
        return @{ app = (AppOf $fg).name; elements = $els }
      } catch { }
      # (The managed copy, if the COM side can't be had.)
      $root = [System.Windows.Automation.AutomationElement]::FromHandle($fg)
      $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
      $out = New-Object System.Collections.ArrayList
      $queue = New-Object System.Collections.Queue
      $queue.Enqueue(@($root, 0))
      $seen = 0
      while ($queue.Count -gt 0 -and $out.Count -lt 300 -and $seen -lt 3000) {
        $item = $queue.Dequeue(); $el = $item[0]; $d = $item[1]; $seen++
        try {
          $info = $el.Current
          $role = $ROLES[$info.ControlType.ProgrammaticName]
          $r = $info.BoundingRectangle
          if ($role -and -not $info.IsOffscreen -and $r.Width -ge 2 -and $r.Height -ge 2 -and -not ($role -eq 'text' -and -not $info.Name) -and -not $info.IsPassword) {
            [void]$out.Add(@{ role = $role; name = ([string]$info.Name).Substring(0, [Math]::Min(80, ([string]$info.Name).Length)); x = [int]$r.X; y = [int]$r.Y; width = [int]$r.Width; height = [int]$r.Height })
          }
        } catch { }
        if ($d -lt 14) { try { $c = $walker.GetFirstChild($el); while ($c -ne $null) { $queue.Enqueue(@($c, ($d + 1))); $c = $walker.GetNextSibling($c) } } catch { } }
      }
      return @{ app = (AppOf $fg).name; elements = $out.ToArray() }
    }
    default { throw "no such step: $($q.op)" }
  }
}

# (Answers in ASCII, every other character as \uXXXX, as the app writes its questions: the console's old code page would change
# a field's "こんにちは" or an app's title on the way out. 2026-12-18.)
function Ascii([string]$j) { return [regex]::Replace($j, '[^\x00-\x7E]', { param($m) '\u{0:x4}' -f [int][char]$m.Value }) }
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  if (-not $line.Trim()) { continue }
  $id = 0
  try {
    $q = $line | ConvertFrom-Json
    $id = $q.id
    $v = Step $q
    [Console]::Out.WriteLine((Ascii (@{ id = $id; ok = $true; value = $v } | ConvertTo-Json -Depth 6 -Compress)))
  } catch {
    [Console]::Out.WriteLine((Ascii (@{ id = $id; ok = $false; error = [string]$_.Exception.Message } | ConvertTo-Json -Compress)))
  }
  [Console]::Out.Flush()
}
