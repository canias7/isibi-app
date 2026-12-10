; LET MY PHONE OPEN THE APP (2026-12-10): uninstalling removes the open-the-app helper's Startup entry and its settings.
; (A helper still running finds its settings gone on its next check, within 2 minutes, and exits.)
!macro customUnInstall
  Delete "$APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\Go Farther helper.vbs"
  Delete "$APPDATA\Go Farther\launcher.json"
  Delete "$APPDATA\Go Farther\launcher.pid"
!macroend
