# Keeps the host's Linux running on Windows (README.md, step 1). In PowerShell, once, in this folder:
#   powershell -ExecutionPolicy Bypass -File .\keep-running.ps1            (another name than Ubuntu-24.04: -Distro NAME)
#   powershell -ExecutionPolicy Bypass -File .\keep-running.ps1 -Remove    (undone)
# It makes one task in Windows' Task Scheduler: from the moment you sign in, and looked at every five minutes, that Linux is on. It
# also tells Windows not to sleep while plugged in. No admin rights, no password; nothing else is changed.
param([string]$Distro = "Ubuntu-24.04", [switch]$Remove)
$ErrorActionPreference = "Stop"
$name = "Go Farther cloud host"
if ($Remove) { Unregister-ScheduledTask -TaskName $name -Confirm:$false; Write-Host "Removed. Linux stops when nobody uses it."; exit 0 }
$me = "$env:USERDOMAIN\$env:USERNAME"
$do = New-ScheduledTaskAction -Execute "wsl.exe" -Argument "-d $Distro --exec sleep infinity"
$atSignIn = New-ScheduledTaskTrigger -AtLogOn -User $me
$often = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
$how = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
$who = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive
Register-ScheduledTask -TaskName $name -Action $do -Trigger @($atSignIn, $often) -Settings $how -Principal $who -Force | Out-Null
powercfg /change standby-timeout-ac 0
Start-ScheduledTask -TaskName $name
Write-Host "Done. $Distro is on, and comes back by itself after a restart, once you have signed in to Windows."
