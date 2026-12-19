# PianoMotion Studio — prototype 0.1.0

Application Windows Electron + React + Three.js pour prototyper des visualisations musicales à partir d'un fichier audio.

## État réel de cette version

Cette archive est une **première base compilable**, pas encore le produit final décrit dans le cahier des charges.

Fonctionnalités présentes :
- Import local de MP3, WAV, OGG, M4A et AAC.
- Lecture audio et barre de progression.
- Estimation légère de hauteurs de notes à partir du signal audio.
- Aperçu 3D Three.js avec clavier et événements lumineux.
- Choix visuel Piano 3D / Marble Motion (l'univers Marble est actuellement une sélection d'interface, son animation complète reste à développer).
- Choix de format 9:16 ou 16:9 dans l'interface.
- Enregistrement de l'aperçu en WebM dans les navigateurs qui prennent en charge MediaRecorder.
- Compilation Windows NSIS via Electron Builder et GitHub Actions.

Limites importantes :
- L'analyse audio actuelle est une estimation monophonique simple. Elle ne sépare pas correctement les accords, les deux mains, les pédales ou les voix polyphoniques d'un vrai morceau de piano.
- Les mains humaines photoréalistes articulées, les trajectoires de doigts, les boules et crochets physiques synchronisés ne sont pas encore implémentés.
- L'export est un enregistrement d'aperçu WebM, pas encore un rendu MP4 hors-ligne. Les dimensions sélectionnées sont des choix d'interface dans ce prototype, pas encore des résolutions de rendu garanties.
- L'export audio vidéo peut varier selon les codecs disponibles sur Windows.

## Prérequis

- Windows 10/11 64 bits
- Node.js 22 LTS ou supérieur
- Git

## Lancer en développement

```bash
npm install
npm run dev
```

Dans un second terminal :

```bash
npm start
```

## Compiler localement

```bash
npm install
npm run dist
```

L'installateur sera généré dans `release/`.

## Compilation automatique GitHub

1. Crée un dépôt GitHub vide, par exemple `PianoMotion-Studio`.
2. Décompresse cette archive.
3. Envoie tous les fichiers et dossiers à la racine du dépôt.
4. Fais un commit/push sur `main` ou `master`.
5. Ouvre l'onglet **Actions** : le workflow `Build Windows installer` démarre automatiquement.
6. À la fin, ouvre l'exécution réussie et télécharge l'artefact `PianoMotion-Studio-Windows`.

Pour publier une Release automatiquement, crée et pousse un tag de version, par exemple :

```bash
git tag v0.1.0
git push origin v0.1.0
```

## Architecture prévue pour la suite

- Transcription polyphonique Audio-to-MIDI (modèle spécialisé, par exemple Basic Pitch ou équivalent).
- Éditeur de notes et correction manuelle.
- Répartition main gauche / main droite.
- Rig de mains 3D et animation des doigts.
- Mode boules avec barres, collisions et crochets ralentisseurs.
- Rendu MP4 hors-ligne avec FFmpeg, formats 9:16 et 16:9 réellement configurés.
- Presets de matériaux, éclairage, caméra et qualité.

## Correctif v0.1.1

- Ajout de `package-lock.json` (requis par `actions/setup-node` avec `cache: npm`, cause de l'échec « Dependencies lock file is not found »).
- Le workflow utilise `npm ci` (installation reproductible).
- `--publish never` ajouté à electron-builder (évite une erreur de jeton lors d'un push de tag).
- Suppression de la dépendance `typescript`, inutilisée.

**Important :** le dossier caché `.github/` doit être poussé sur GitHub (avec `git add .`, pas par glisser-déposer web, qui l'ignore parfois).

## Dépannage

Si GitHub Actions échoue, ouvre le job et copie les premières lignes rouges de l'étape en erreur. Ne supprime pas les fichiers de configuration du workflow.
