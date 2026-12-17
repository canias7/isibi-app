# COMPUTER CONTROL ON WINDOWS (owner, 2026-12-17; computer-native.js keeps this running while computer control is used).
# In: one line of JSON per step on stdin, { id, op, ... } with physical pixels. Out: one line of JSON per step,
# { id, ok, value } or { id, ok: false, error }. Mouse and keys: SendInput. Which app is where: the window under a point and
# its process. The buttons list: UI Automation on the window in front. Nothing is kept between steps; nothing is logged.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
# (The client-side providers turn plain Windows controls, such as Notepad's text area and its menu, into fields and menu items. On a
# real Windows machine, 2026-12-17, they weren't loaded by themselves: Notepad showed only two blank panes and no elements.)
try { [System.Windows.Automation.ClientSettings]::RegisterClientSideProviderAssembly([System.Reflection.AssemblyName]'UIAutomationClientsideProviders, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35') } catch { }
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
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] public static extern IntPtr GetTopWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);
  public static void Mouse(uint flags, int data) { var i = new INPUT[1]; i[0].type = 0; i[0].u.mi.dwFlags = flags; i[0].u.mi.mouseData = data; SendInput(1, i, Marshal.SizeOf(typeof(INPUT))); }
  public static void Key(ushort vk, bool up) { var i = new INPUT[1]; i[0].type = 1; i[0].u.ki.wVk = vk; i[0].u.ki.dwFlags = (uint)(up ? 2 : 0) | (uint)(IsExtended(vk) ? 1 : 0); SendInput(1, i, Marshal.SizeOf(typeof(INPUT))); }
  public static void Char(char c) { var i = new INPUT[2]; i[0].type = 1; i[0].u.ki.wScan = c; i[0].u.ki.dwFlags = 4; i[1].type = 1; i[1].u.ki.wScan = c; i[1].u.ki.dwFlags = 4 | 2; SendInput(2, i, Marshal.SizeOf(typeof(INPUT))); }
  static bool IsExtended(ushort vk) { return (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E || vk == 0x5B; }
  public static bool Cloaked(IntPtr h) { int v; return DwmGetWindowAttribute(h, 14, out v, 4) == 0 && v != 0; }
}
'@
try { [void][GfInput]::SetProcessDpiAwarenessContext([IntPtr](-4)) } catch { }

$VK = @{ 'return' = 0x0D; 'tab' = 0x09; 'space' = 0x20; 'backspace' = 0x08; 'escape' = 0x1B; 'delete' = 0x2E; 'insert' = 0x2D; 'left' = 0x25; 'up' = 0x26; 'right' = 0x27; 'down' = 0x28; 'home' = 0x24; 'end' = 0x23; 'pageup' = 0x21; 'pagedown' = 0x22 }
1..20 | ForEach-Object { $VK["f$_"] = 0x6F + $_ }
$MODVK = @{ 'ctrl' = 0x11; 'shift' = 0x10; 'alt' = 0x12; 'cmd' = 0x5B }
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
    'type' { foreach ($c in ([string]$q.text).ToCharArray()) { if ($c -eq "`n") { [GfInput]::Key(0x0D, $false); [GfInput]::Key(0x0D, $true) } elseif ($c -ne "`r") { [GfInput]::Char($c) } }; return $true }
    'openApp' {
      $name = [string]$q.name
      try { Start-Process -FilePath $name -ErrorAction Stop; return $true } catch { }
      $dirs = @("$env:ProgramData\Microsoft\Windows\Start Menu\Programs", "$env:APPDATA\Microsoft\Windows\Start Menu\Programs")
      $lnk = Get-ChildItem -Path $dirs -Filter '*.lnk' -Recurse -ErrorAction SilentlyContinue | Where-Object { $_.BaseName -like "*$name*" } | Select-Object -First 1
      if ($lnk) { Start-Process -FilePath $lnk.FullName; return $true }
      throw "no app called $name on this computer"
    }
    'elements' {
      $fg = [GfInput]::GetForegroundWindow()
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

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  if (-not $line.Trim()) { continue }
  $id = 0
  try {
    $q = $line | ConvertFrom-Json
    $id = $q.id
    $v = Step $q
    [Console]::Out.WriteLine((@{ id = $id; ok = $true; value = $v } | ConvertTo-Json -Depth 6 -Compress))
  } catch {
    [Console]::Out.WriteLine((@{ id = $id; ok = $false; error = [string]$_.Exception.Message } | ConvertTo-Json -Compress))
  }
  [Console]::Out.Flush()
}
