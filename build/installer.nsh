; Le démarrage avec Windows ne doit pas survivre à la désinstallation. Une mise à jour, elle, le conserve.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "monolith.launcher"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "monolith.launcher"
  ${endIf}
!macroend
