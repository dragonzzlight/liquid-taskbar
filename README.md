# Liquid Taskbar

Une barre des tâches Windows 11 en **verre liquide** : transparente, animée et personnalisable.

![Icône](build/icon.png)

## Télécharger

➡️ **[Télécharger la dernière version](../../releases/latest)**, puis lance `Liquid-Taskbar-Setup.exe`.

> Windows peut afficher « Windows a protégé votre ordinateur » car l'appli n'est pas signée :
> clique sur **Informations complémentaires** puis **Exécuter quand même**.

## Fonctionnalités

- **Vrai verre liquide** : flou, réfraction des bords, texte clair ou foncé selon le fond
- **Barre pleine largeur** ou **pilules flottantes** ; les fenêtres agrandies s'arrêtent au-dessus
- **Musique** : Spotify, YouTube Music, Deezer… dans la barre, ou en lecteur détachable par glisser-déposer
- **Panneaux en verre** : Démarrer (recherche d'applis, de fichiers, sur le web), son / Wi-Fi / luminosité, calendrier
- **Thèmes** (verre clair, sombre, cristal, mats colorés), **logos Démarrer** selon le thème ou image perso
- **Animations** : lentille liquide entre les icônes, ouverture des applis depuis leur icône, panneaux qui jaillissent de la barre
- Réglage **verre dépoli**, taille des icônes, lancement au démarrage

## Configuration requise

- Windows 11 (64 bits)
- [.NET Desktop Runtime 8 ou plus](https://dotnet.microsoft.com/download/dotnet) pour le lecteur de musique

## En cas de problème

Menu Démarrer → **Restaurer la barre Windows** remet la barre d'origine.
La désinstallation (Paramètres → Applications) la remet aussi automatiquement.

## Compiler soi-même

```powershell
npm install
build-media.cmd          # assistant musique (.NET SDK 8+)
npm start                # lancer en mode développement
npm run dist             # créer l'installateur dans dist/
```

Windows limite les chemins à 260 caractères : si `npm run dist` échoue, place le projet dans un dossier court (ex. `C:\dev\liquid-taskbar`).

## Site de téléchargement

Le dossier [`site/`](site) contient la page de téléchargement, déployable sur [Render](https://render.com) grâce à [`render.yaml`](render.yaml).
