// A REAL WINDOWS SCREEN FOR THE TESTS (2026-12-22): the mouse, the keys, a picture of the whole screen, the display's scaling and
// the taskbar's buttons, through PowerShell and Windows itself. Used by one-view-electron.js and desk-app-cases.js on Windows only.
"use strict";
const { execFile } = require("child_process");
const CS = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public class T {
 [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, IntPtr e);
 [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, IntPtr e);
 [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint a, int p, IntPtr v, uint f);
 [DllImport("user32.dll")] public static extern uint GetDpiForSystem();
 [DllImport("user32.dll")] public static extern IntPtr MonitorFromPoint(System.Drawing.Point p, uint f);
 [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr m, int t, out uint x, out uint y);
}
'@ -ReferencedAssemblies System.Drawing.Primitives,System.Drawing,System.Runtime.InteropServices -ErrorAction SilentlyContinue
[void][T]::SetProcessDpiAwarenessContext([IntPtr](-4))
`;
const ps = (s, timeout = 40000) => new Promise((ok) => execFile("pwsh", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from("$ProgressPreference='SilentlyContinue'\n" + CS + s, "utf16le").toString("base64")], { timeout, windowsHide: true, maxBuffer: 8e6 }, (e, out, err) => ok({ ok: !e, out: String(out || "").trim(), err: String(err || (e && e.message) || "").trim().slice(0, 600) })));
const n = Math.round;
/** Points on the screen here are the screen's own (dipToScreenPoint). */
const drag = (a, b) => ps(`[void][T]::SetCursorPos(${n(a.x)},${n(a.y)}); Start-Sleep -m 200; [T]::mouse_event(2,0,0,0,0); Start-Sleep -m 150
for ($i=1; $i -le 20; $i++) { [void][T]::SetCursorPos([int](${n(a.x)}+(${n(b.x - a.x)})*$i/20),[int](${n(a.y)}+(${n(b.y - a.y)})*$i/20)); [T]::mouse_event(1,0,0,0,0); Start-Sleep -m 25 }
Start-Sleep -m 300; [T]::mouse_event(4,0,0,0,0)`);
const click = (a, twice) => ps(`[void][T]::SetCursorPos(${n(a.x)},${n(a.y)}); Start-Sleep -m 200; foreach ($i in 1..${twice ? 2 : 1}) { [T]::mouse_event(2,0,0,0,0); [T]::mouse_event(4,0,0,0,0); Start-Sleep -m 60 }`);
const VK = { win: 0x5b, ctrl: 0x11, shift: 0x12 - 2, alt: 0x12, left: 0x25, up: 0x26, right: 0x27, down: 0x28, esc: 0x1b, f11: 0x7a, f4: 0x73, "+": 0xbb, "-": 0xbd };
/** Keys pressed together: "win+left", "ctrl+n". */
const keys = (combo) => { const k = (combo === "ctrl++" ? ["ctrl", "+"] : combo.split("+")).map((x) => VK[x] || x.toUpperCase().charCodeAt(0)); const ext = (v) => (v === 0x5b || (v >= 0x25 && v <= 0x28) ? 1 : 0); return ps(k.map((v) => `[T]::keybd_event(${v},0,${ext(v)},0); Start-Sleep -m 40`).concat([...k].reverse().map((v) => `[T]::keybd_event(${v},0,${2 + ext(v)},0); Start-Sleep -m 20`)).join("\n")); };
const picture = (file) => ps(`$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $m=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($m); $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m.Save('${String(file).replace(/'/g, "''")}'); "$($b.Width)x$($b.Height)"`);
/** The display's own scaling, `steps` above its recommended one (0: 100, 2: 150 percent). → the percent it is now. */
const scale = async (steps) => { const r = await ps(`[void][T]::SystemParametersInfo(0x009F,${steps},[IntPtr]::Zero,1); Start-Sleep 3; $x=[uint32]0; $y=[uint32]0; [void][T]::GetDpiForMonitor([T]::MonitorFromPoint([System.Drawing.Point]::new(5,5),1),0,[ref]$x,[ref]$y); $x`); return n((Number(r.out) || 0) / 96 * 100); };
/** The taskbar's buttons, by name. */
const taskbar = async () => { const r = await ps(`Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$root=[System.Windows.Automation.AutomationElement]::RootElement; $t=$root.FindFirst('Children',(New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty,'Shell_TrayWnd')))
if ($t) { $t.FindAll('Descendants',(New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button))) | ForEach-Object { $_.Current.Name } }`); return r.out.split(/\r?\n/).filter(Boolean); };
module.exports = { ps, drag, click, keys, picture, scale, taskbar };
