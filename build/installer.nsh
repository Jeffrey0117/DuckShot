; DuckShot doorbell (resources\doorbell\DuckShotDoorbell.exe) runs all the time and starts with Windows.
; Stop it before files are replaced or removed, and remove its start-with-Windows entry on uninstall.

!macro customInit
  nsExec::Exec 'taskkill /F /IM DuckShotDoorbell.exe'
!macroend

!macro customUnInstall
  nsExec::Exec 'taskkill /F /IM DuckShotDoorbell.exe'
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Doorbell-duckshot"
  Delete "$LOCALAPPDATA\Dukshot\doorbell-autostart-set"
!macroend
