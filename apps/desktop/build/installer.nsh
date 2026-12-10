; Extra steps for the Windows .exe installer (electron-builder.yml → nsis.include). Not used by the Store package.
; QA 2026-12-10 S9: uninstalling the .exe left Connect's own registry entries behind, so connect:// links and
; "Open at login" still pointed at a Connect that was no longer there (and fought with the Store copy).
; Only on a real uninstall — an update also runs the old uninstaller, and must keep them.
; Never touches the person's data (%APPDATA%\Connect: sign-in, settings, downloads list).

; 0.4.0 renamed the app "Connect" -> "JD Connect" (shortcuts and toasts), while the program file stays Connect.exe.
; On an update electron-builder renames the old "Connect" shortcuts to "JD Connect". That rename can't happen when a
; "JD Connect" shortcut already exists (for example from another app with that name), so here:
;  - an old "Connect" shortcut that starts OUR Connect.exe is renamed if the new name is free,
;  - deleted if a "JD Connect" shortcut for our Connect.exe is already there (no duplicates),
;  - kept in every other case (we never touch shortcuts of other programs).
; NSIS can't read a shortcut's target, so a short PowerShell command does; the paths go in through environment
; variables so names with spaces or quotes can't break the command. If PowerShell isn't there, nothing changes.

!macro jdcShortcutVerdict OLD NEW
  System::Call 'Kernel32::SetEnvironmentVariable(t "JDC_OLD", t "${OLD}")i'
  System::Call 'Kernel32::SetEnvironmentVariable(t "JDC_NEW", t "${NEW}")i'
  System::Call 'Kernel32::SetEnvironmentVariable(t "JDC_EXE", t "$INSTDIR\${APP_EXECUTABLE_FILENAME}")i'
  nsExec::ExecToStack `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$s = New-Object -ComObject WScript.Shell; if ($$s.CreateShortcut($$env:JDC_OLD).TargetPath -ine $$env:JDC_EXE) { 'keep' } elseif (-not (Test-Path -LiteralPath $$env:JDC_NEW)) { 'rename' } elseif ($$s.CreateShortcut($$env:JDC_NEW).TargetPath -ieq $$env:JDC_EXE) { 'delete' } else { 'ours' }"`
  Pop $R8 ; exit code
  Pop $R9 ; output: keep / rename / delete / ours (= old one is ours, the new name belongs to something else)
  StrCpy $R9 $R9 4 ; first 4 letters (the output ends with a line break): keep / rena / dele / ours
  ${If} $R8 != 0
    StrCpy $R9 "keep" ; PowerShell missing or failed: change nothing
  ${EndIf}
!macroend

!macro jdcTidyOldShortcut OLD NEW
  ${If} ${FileExists} "${OLD}"
    Push $R8
    Push $R9
    !insertmacro jdcShortcutVerdict "${OLD}" "${NEW}"
    ${If} $R9 == "rena"
      Rename "${OLD}" "${NEW}"
      WinShell::SetLnkAUMI "${NEW}" "${APP_ID}"
    ${ElseIf} $R9 == "dele"
      WinShell::UninstShortcut "${OLD}"
      Delete "${OLD}"
    ${EndIf}
    Pop $R9
    Pop $R8
  ${EndIf}
!macroend

!macro customInstall
  !insertmacro jdcTidyOldShortcut "$DESKTOP\Connect.lnk" "$DESKTOP\${SHORTCUT_NAME}.lnk"
  !insertmacro jdcTidyOldShortcut "$SMPROGRAMS\Connect.lnk" "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend

; Uninstall (not the quiet uninstall an update runs): electron-builder removes the "JD Connect" shortcuts; also
; remove an old "Connect" shortcut left behind, but only when it starts our Connect.exe.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; connect:// link handler written by app.setAsDefaultProtocolClient (main.ts)
    DeleteRegKey HKCU "Software\Classes\connect"
    ; "Open at login" (app.setLoginItemSettings writes the value under the app's ID, main.ts setAppUserModelId)
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "in.jdconnect.app.desktop"
    ; Toast activator registered for notification clicks (main.ts TOAST_ACTIVATOR_CLSID)
    DeleteRegKey HKCU "Software\Classes\CLSID\{CD6F36A1-A634-4824-B2A0-25FC5F761893}"
    ${If} ${FileExists} "$DESKTOP\Connect.lnk"
      Push $R8
      Push $R9
      !insertmacro jdcShortcutVerdict "$DESKTOP\Connect.lnk" "$DESKTOP\${SHORTCUT_NAME}.lnk"
      ${If} $R9 S!= "keep"
        WinShell::UninstShortcut "$DESKTOP\Connect.lnk"
        Delete "$DESKTOP\Connect.lnk"
      ${EndIf}
      Pop $R9
      Pop $R8
    ${EndIf}
    ${If} ${FileExists} "$SMPROGRAMS\Connect.lnk"
      Push $R8
      Push $R9
      !insertmacro jdcShortcutVerdict "$SMPROGRAMS\Connect.lnk" "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"
      ${If} $R9 S!= "keep"
        WinShell::UninstShortcut "$SMPROGRAMS\Connect.lnk"
        Delete "$SMPROGRAMS\Connect.lnk"
      ${EndIf}
      Pop $R9
      Pop $R8
    ${EndIf}
  ${endIf}
!macroend
