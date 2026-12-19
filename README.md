# PianoMotion Studio 0.2

Transforme une musique de piano en vidéo prête à publier (TikTok, Reels, Shorts, YouTube) :

1. **Import** de n'importe quel audio : MP3, WAV, **AAC / M4A**, OGG, FLAC, Opus… (ou le son d'une vidéo MP4). Le décodage passe par ffmpeg intégré.
2. **Analyse réelle** du morceau : transcription polyphonique audio → notes (modèle Basic Pitch de Spotify, exécuté localement, sans Internet).
3. **MIDI** : export en `.mid`, ou import d'un MIDI existant à la place de l'analyse.
4. **Deux thèmes** au choix : *Nocturne* (noir, clavier bleu, notes de braise) et *Aurore* (nuit violette, notes cristal, étoiles).
5. **Export MP4** (H.264 + AAC) en 9:16 ou 16:9, 720p / 1080p / 1440p, 30 ou 60 i/s, avec choix de l'extrait (15 s, 30 s, 60 s ou tout).

## Compilation automatique (GitHub)

Poussez ce dossier sur GitHub (branches `main` ou `master`) : le workflow `.github/workflows/build-windows.yml` démarre seul et produit l'installateur `.exe`
(onglet **Actions** > dernière exécution > *Artifacts* > `PianoMotion-Studio-Windows`).
Un tag `v*` (ex. `v0.2.0`) publie aussi l'installateur dans *Releases*.

> Le dossier caché `.github/` et le fichier `package-lock.json` doivent être poussés. Utilisez `git add .` (le glisser-déposer web ignore parfois les dossiers cachés).

## Développement

```bash
npm ci
npm run dist        # installateur Windows (dans release/)
npm run build && npm start   # lancer l'application depuis les sources
```

## Auto-diagnostic

L'application embarque un test de bout en bout (décodage → analyse → export MP4) :

```bash
PM_SELFTEST=chemin/musique.aac PM_SELFTEST_OUT=test.mp4 PM_SELFTEST_SECONDS=4 npm start
```
(sous Windows PowerShell : `$env:PM_SELFTEST="..."; npm start`). Le résultat s'affiche dans la console (`SELFTEST_RESULT`).

## Limites connues

- La transcription est très bonne sur le piano seul mais n'est pas parfaite : les réglages *Sensibilité* et *Durée minimale* permettent d'ajuster, et un MIDI corrigé à la main peut être réimporté.
- Les mains du pianiste ne sont pas générées : la vidéo montre le clavier, les notes et les effets.
- Sans carte graphique compatible WebGL, l'analyse utilise le processeur (plus lente : de l'ordre de 1,5× la durée du morceau).
