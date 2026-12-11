!macro NSIS_HOOK_POSTINSTALL
  ReadRegStr $R8 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.mo3en.planner"
  ${If} $R8 != ""
    StrCpy $R9 "$\"$INSTDIR\Mo3en.exe$\" --startup"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.mo3en.planner" $R9
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    ReadRegStr $R8 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.mo3en.planner"
    StrCpy $R9 "$\"$INSTDIR\Mo3en.exe$\" --startup"
    ${If} $R8 == $R9
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.mo3en.planner"
    ${EndIf}
  ${EndIf}
!macroend
