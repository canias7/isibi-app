# Keeps the host's Linux running on Windows (README.md, step 1). In PowerShell, once, in this folder:
#   powershell -ExecutionPolicy Bypass -File .\keep-running.ps1            (it finds your Ubuntu; another Linux: -Distro NAME)
#   powershell -ExecutionPolicy Bypass -File .\keep-running.ps1 -Remove    (undone)
#   powershell -ExecutionPolicy Bypass -File .\keep-running.ps1 -Pause     (the cloud is off, to play a game say; the first line above turns it on again)
# It makes one task in Windows' Task Scheduler: from the moment you sign in, and looked at every five minutes, that Linux is on, with
# no window that could be closed by mistake. It also tells Windows not to sleep while plugged in. No admin rights, no password; nothing else is changed.
param([string]$Distro = "", [switch]$Remove, [switch]$Pause)
$ErrorActionPreference = "Stop"
$name = "Go Farther cloud host"
if ($Remove) { Unregister-ScheduledTask -TaskName $name -Confirm:$false; Write-Host "Removed. Linux stops when nobody uses it."; exit 0 }
# (wsl.exe writes its list with an empty character after each letter)
$have = @(wsl.exe -l -q | ForEach-Object { ($_ -replace "`0", "").Trim() } | Where-Object { $_ })
if (-not $Distro) { $Distro = $have | Where-Object { $_ -like "Ubuntu*" } | Select-Object -First 1 }
if (-not $Distro -or $have -notcontains $Distro) { Write-Host "Not done: no Linux of that name here. There is: $($have -join ', '). Say which with -Distro NAME."; exit 1 }
$me = "$env:USERDOMAIN\$env:USERNAME"
if ($Pause) {
  # (Switched off first: looked at every five minutes, it would start Linux again.)
  Disable-ScheduledTask -TaskName $name | Out-Null; Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  wsl.exe --terminate $Distro | Out-Null
  Write-Host "Paused: the cloud is off, and messages wait until it is on. To turn it on again, run this without -Pause."; exit 0
}
$do = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless wsl.exe -d $Distro --exec sleep infinity"
$atSignIn = New-ScheduledTaskTrigger -AtLogOn -User $me
$often = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
$how = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
$who = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive
Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName $name -Action $do -Trigger @($atSignIn, $often) -Settings $how -Principal $who -Force | Out-Null
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
Start-ScheduledTask -TaskName $name
Start-Sleep -Seconds 5
if ((Get-ScheduledTask -TaskName $name).State -ne "Running") { Write-Host "Not done: the task was made, but it does not stay on."; exit 1 }
Write-Host "Done. $Distro is on, and comes back by itself after a restart, once you have signed in to Windows."
