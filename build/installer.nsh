; Le démarrage avec Windows ne doit pas survivre à la désinstallation. Une mise à jour, elle, le conserve.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "monolith.launcher"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "monolith.launcher"
  ${endIf}
!macroend

; Mise à jour lancée par Monolith (--updated) : aucune question, juste une petite fenêtre sombre avec sa barre,
; puis Monolith se rouvre. La première installation garde l'assistant habituel.
!define DARK 0x161A26
!define LIGHT 0xF4F5FA

!macro customHeader
  !ifndef BUILD_UNINSTALLER
    LangString updating ${LANG_ENGLISH} "Updating Monolith…"
    LangString updating ${LANG_FRENCH} "Mise à jour de Monolith…"
    LangString updating ${LANG_SPANISHINTERNATIONAL} "Actualizando Monolith…"
    LangString updating ${LANG_GERMAN} "Monolith wird aktualisiert…"
    LangString updating ${LANG_RUSSIAN} "Обновление Monolith…"
    LangString updating ${LANG_SIMPCHINESE} "正在更新 Monolith…"
  !endif
!macroend

!macro hideControl PARENT ID
  GetDlgItem $1 ${PARENT} ${ID}
  ShowWindow $1 ${SW_HIDE}
!macroend

!macro customPageAfterChangeDir
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW updateLook

  Function updateLook
    ${ifNot} ${isUpdated}
      Return
    ${endIf}

    ; En-tête, lignes et boutons de l'assistant
    !insertmacro hideControl $HWNDPARENT 1
    !insertmacro hideControl $HWNDPARENT 2
    !insertmacro hideControl $HWNDPARENT 3
    !insertmacro hideControl $HWNDPARENT 1028
    !insertmacro hideControl $HWNDPARENT 1034
    !insertmacro hideControl $HWNDPARENT 1035
    !insertmacro hideControl $HWNDPARENT 1036
    !insertmacro hideControl $HWNDPARENT 1037
    !insertmacro hideControl $HWNDPARENT 1038
    !insertmacro hideControl $HWNDPARENT 1039
    !insertmacro hideControl $HWNDPARENT 1045
    !insertmacro hideControl $HWNDPARENT 1256

    ; $2 : page de progression ; $3 et $4 : largeur et hauteur de la petite fenêtre
    FindWindow $2 "#32770" "" $HWNDPARENT
    !insertmacro hideControl $2 1016
    !insertmacro hideControl $2 1027
    System::Call 'user32::GetWindowRect(p $HWNDPARENT, @ r0)'
    System::Call '*$0(i .r5, i .r6, i .r7, i .r8)'
    IntOp $3 $7 - $5
    IntOp $4 $3 * 34
    IntOp $4 $4 / 100

    ; Sans bordure, au centre de l'écran
    System::Call 'user32::SetWindowLong(p $HWNDPARENT, i -16, i 0x90000000)'
    System::Call 'user32::GetSystemMetrics(i 0) i .r5'
    System::Call 'user32::GetSystemMetrics(i 1) i .r6'
    IntOp $5 $5 - $3
    IntOp $5 $5 / 2
    IntOp $6 $6 - $4
    IntOp $6 $6 / 2
    System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r5, i r6, i r3, i r4, i 0x24)'
    System::Call 'user32::SetWindowPos(p r2, p 0, i 0, i 0, i r3, i r4, i 0x4)'
    SetCtlColors $HWNDPARENT ${LIGHT} ${DARK}
    SetCtlColors $2 ${LIGHT} ${DARK}

    ; Marges d'un dixième, texte puis barre
    IntOp $5 $3 / 10
    IntOp $6 $3 - $5
    IntOp $6 $6 - $5
    IntOp $7 $4 / 4
    GetDlgItem $1 $2 1006
    SetCtlColors $1 ${LIGHT} ${DARK}
    CreateFont $0 "Segoe UI" 13 600
    SendMessage $1 ${WM_SETFONT} $0 1
    SendMessage $1 ${WM_SETTEXT} 0 "STR:$(updating)"
    System::Call 'user32::SetWindowPos(p r1, p 0, i r5, i r7, i r6, i r7, i 0x4)'
    IntOp $7 $4 * 62
    IntOp $7 $7 / 100
    IntOp $8 $4 / 16
    GetDlgItem $1 $2 1004
    System::Call 'uxtheme::SetWindowTheme(p r1, w " ", w " ")'
    System::Call 'user32::SetWindowLong(p r1, i -20, i 0)'
    ; Couleurs au format BGR : la barre, puis son fond
    SendMessage $1 0x0409 0 0xFAF5F4
    SendMessage $1 0x2001 0 0x43352E
    System::Call 'user32::SetWindowPos(p r1, p 0, i r5, i r7, i r6, i r8, i 0x24)'
  FunctionEnd
!macroend

!macro customFinishPage
  Function StartApp
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endIf}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  Function finishUpdate
    ${if} ${isUpdated}
      Call StartApp
      !insertmacro quitSuccess
    ${endIf}
  FunctionEnd

  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION StartApp
  !define MUI_PAGE_CUSTOMFUNCTION_PRE finishUpdate
  !insertmacro MUI_PAGE_FINISH
!macroend
