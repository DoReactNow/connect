; Extra steps for the Windows .exe installer (electron-builder.yml → nsis.include). Not used by the Store package.
; QA 2026-12-10 S9: uninstalling the .exe left Connect's own registry entries behind, so connect:// links and
; "Open at login" still pointed at a Connect that was no longer there (and fought with the Store copy).
; Only on a real uninstall — an update also runs the old uninstaller, and must keep them.
; Never touches the person's data (%APPDATA%\Connect: sign-in, settings, downloads list).

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; connect:// link handler written by app.setAsDefaultProtocolClient (main.ts)
    DeleteRegKey HKCU "Software\Classes\connect"
    ; "Open at login" (app.setLoginItemSettings writes the value under the app's ID, main.ts setAppUserModelId)
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "in.jdconnect.app.desktop"
    ; Toast activator registered for notification clicks (main.ts TOAST_ACTIVATOR_CLSID)
    DeleteRegKey HKCU "Software\Classes\CLSID\{CD6F36A1-A634-4824-B2A0-25FC5F761893}"
  ${endIf}
!macroend
