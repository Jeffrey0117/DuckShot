; DuckShot doorbell (resources\doorbell\DuckShotDoorbell.exe) runs all the time and starts with Windows.
; Stop it before files are replaced or removed, and remove its start-with-Windows entry on uninstall.

!macro customInit
  nsExec::Exec 'taskkill /F /IM DuckShotDoorbell.exe'
!macroend

!macro customUnInstall
  nsExec::Exec 'taskkill /F /IM DuckShotDoorbell.exe'
  ; An update runs this uninstaller too. Leave the start-with-Windows choice alone then: with the marker
  ; gone the doorbell would turn autostart back on for someone who had turned it off.
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Doorbell-duckshot"
    Delete "$LOCALAPPDATA\Dukshot\doorbell-autostart-set"
  ${endIf}
!macroend

!macro customInstall
  ; Start-with-Windows that is on keeps pointing at this install, also when an update moved the folder.
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Doorbell-duckshot"
  ${if} $0 != ""
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Doorbell-duckshot" '"$INSTDIR\resources\doorbell\DuckShotDoorbell.exe"'
  ${endIf}
!macroend
