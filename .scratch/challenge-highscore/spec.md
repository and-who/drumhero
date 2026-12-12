# Spec: Challenge-Highscore nur für geschaffte Level, Highscore-Hinweise

Status: done

Quelle: FR-18 und FR-19 in `FEATURE-REQUESTS.md`. Baut auf dem Challenge-Modus auf (`.scratch/challenge-mode/spec.md`).

## Geschafft statt erreicht (FR-18)

- **Geschafft** ist ein Level (Stufe, BPM), wenn das Aufstiegskriterium erfüllt ist: Accuracy im Schnitt ≥ `upAccuracy` über `holdBars` Takte. Das ist der Moment, in dem der Aufstieg entschieden wird. Nur gespielte Level zählen nicht mehr.
- Ganz oben (300 BPM, letzte Stufe) gibt es keinen Aufstieg. Hält man dort das Kriterium, ist das Level trotzdem geschafft; danach wird neu gezählt.
- `Challenge.barPlayed` gibt das geschaffte Level zurück (`ChallengePass`: Stufe, BPM, Pattern der Stufe), sonst null. `Challenge.result()` liefert das höchste geschaffte Level (nach Tempo, dann Stufe) und null, solange keins geschafft ist. Ein Lauf ohne geschafftes Level speichert kein Challenge-Ergebnis; das Ergebnis zeigt dann „Highest level passed: none yet“.
- Songs: Teilweise geschaffte Runden bleiben sichtbar, z. B. „125 BPM · stage 2/3“ = Stufe 2 bei 125 BPM geschafft. Ein Tempo ist für den Song ganz geschafft, wenn seine letzte Stufe geschafft ist.

## Song-Challenge zählt für die Patterns (FR-18)

- Jede Section eines Songs trägt die `patternId` ihres Parts. Die Stufen der Challenge (`challengeStages`) haben die Id ihres Patterns; ein Pattern kann mehrere Stufen haben.
- `ChallengeResult.patterns`: höchstes geschafftes Tempo je Stufen-Pattern.
- Score-Book (`buildScoreBook`, `addToScoreBook`): Ein Song-Lauf legt für jedes darin geschaffte Pattern einen eigenen Eintrag in dessen Score-Historie an (`ScoreEntry.song` = Id des Songs, `challenge` = 1 Stufe mit dem Tempo). Gespeichert wird nur der Lauf des Songs; die Einträge werden beim Laden abgeleitet.
- Diese Einträge zählen nur für den Challenge-Highscore des Patterns, nicht für Accuracy-Highscore, Tier, Diagramm und Anzahl der Versuche (`attempts`). Die Score-Historie zeigt beim Challenge-Highscore „in <Songname>“ statt „from <BPM>“, auch wenn das Pattern sonst noch nie gespielt wurde.

## Alte Ergebnisse

- `RunRecord.formatVersion` 2. Läufe mit Version 1 verlieren beim Laden ihr Challenge-Ergebnis (`migrateRun`), weil es das höchste gespielte, nicht das geschaffte Level ist. Accuracy und Rest des Laufs bleiben.

## Highscore-Hinweise (FR-19)

- **Challenge, live:** Schafft man ein Level, das einen Challenge-Highscore schlägt, erscheint über den Lanes „★ NEW HIGHSCORE ★“ mit einer Zeile pro Highscore, z. B. „125 BPM · stage 2/3“ (Song oder Pattern selbst) und „Single Paradiddle · 125 BPM“ (Pattern in einer Song-Challenge). Der Hinweis springt auf, leuchtet und blendet nach etwa 3 s aus (`drawHighscoreFlash` in `renderer.ts`).
- Verglichen wird mit den Highscores vor dem Lauf (`challengeBests`, beim Start des Laufs aus dem Score-Book). Ein geschlagener Highscore wird im Lauf fortgeschrieben, sodass dasselbe Level nicht zweimal angezeigt wird (`passHighscores`).
- Gibt es vor dem Lauf noch keinen Challenge-Highscore (für den Song bzw. das Pattern), gibt es keinen Hinweis.
- **Besserer Tier, im Ergebnis:** Ist der Tier besser als der des bisherigen Accuracy-Highscores, steht neben dem Tier fest „New highscore“ mit dem bisherigen Tier und der Accuracy, ohne Animation. Die Zeile „New highscore! Previous best: …“ entfällt dann. Beim ersten Lauf eines Patterns gibt es keinen Hinweis.
