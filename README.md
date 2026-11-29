# Holy Pitch!

*(anciennement Octavia, son nom de code : les clés de stockage local `octavia.*` sont gardées pour ne pas perdre les réglages.)*

Appli web d'entraînement vocal, façon Vocalista : vocalises transposées demi-ton par demi-ton, piano de référence, évaluation de la justesse note par note au micro.

## Lancer

```bash
npm install
npm run dev      # http://localhost:5173 (localhost = micro autorisé)
npm run build    # dist/index.html, un seul fichier autonome
```

Le micro exige HTTPS ou `localhost`. Ouvrir le HTML en `file://` ne marche pas partout. En prod, GitHub Pages (workflow `.github/workflows/pages.yml`) sert l'appli en HTTPS.

## Structure

```
src/
  main.tsx              point d'entrée React
  App.tsx               UI : bibliothèque, scène, transport, réglages, micro
  styles.css            thème clair/sombre, layout
  components/Piano.tsx  clavier cliquable (note de référence sans avancer l'exercice)
  audio/
    synth.ts            synthé additif Web Audio (piano, doux, orgue)
    player.ts           séquenceur à lookahead, tempo modifiable en cours de lecture
    pitch.ts            détection de hauteur par autocorrélation
    mic.ts              accès micro, gestion des erreurs navigateur/OS
  lib/
    notes.ts            noms de notes, 3 notations (C4 / Do4 / Do3), MIDI <-> Hz
    exercises.ts        12 exercices, parseur de motifs en degrés, tessitures, parcours
    grading.ts          verdict par note (juste / presque / faux / octave / non entendu), scores
    prefs.ts            préférences en localStorage (clé octavia.prefs.v1)
    micHelp.ts          messages d'aide micro
tests/parity.py         test Playwright : compare le DOM de ce build à l'Octavia.html d'origine
```

## Origine

Sources reconstruites à partir du build minifié `Octavia.html` (Vite + React 18). Le test `tests/parity.py` (valable pour le commit initial, avant les évolutions) rejoue 23 scénarios (changement d'exercice, motif perso, notations, tessiture, navigation, vitesse, lecture/pause, micro) sur les deux versions : DOM identique sur les 23.

## Feuille de route (les 7 besoins de départ)

| # | Besoin | État |
|---|---|---|
| 1 | Vrais noms de notes avec octave (Sol2) | ✅ 3 notations, dièses/bémols auto |
| 2 | Vitesse réglable type YouTube | ✅ 0,25× à 2×, pastilles + slider, raccourcis `<` `>` |
| 3 | Enregistrer sa voix et se réécouter | ✅ prise automatique voix + piano, en mémoire, réécoute et téléchargement |
| 4 | Feedback auto sur les transitions faibles, montée vs descente | 🟡 verdict par note + tonalités à retravailler, pas d'analyse par intervalle ni par sens |
| 5 | Suivi de progression par exercice dans le temps | ❌ score de session uniquement, rien n'est historisé |
| 6 | Navigation au scratch / swipe dans l'exercice | 🟡 saut par tonalité (clic, flèches), pas de scrub dans la timeline |
| 7 | Règle de notes : tap = son de référence sans avancer | ✅ clavier cliquable |
| bonus | Vue piano-roll défilante + courbe de hauteur en temps réel | ❌ l'UI actuelle est en cartes, pas en piano-roll |
