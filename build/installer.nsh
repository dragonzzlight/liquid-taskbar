; Avant de désinstaller : on remet la barre des tâches Windows d'origine
!macro customUnInit
  ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --restore'
  Sleep 1500
!macroend

; Raccourci « Restaurer la barre Windows » dans le menu Démarrer
!macro customInstall
  CreateShortCut "$SMPROGRAMS\Restaurer la barre Windows.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--restore" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
!macroend
!macro customUnInstall
  Delete "$SMPROGRAMS\Restaurer la barre Windows.lnk"
!macroend
