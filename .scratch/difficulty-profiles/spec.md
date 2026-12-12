# Spec: Schwierigkeits-Profile mit eigenen Highscores

Status: ready-for-agent

Quelle: FR-20 in `FEATURE-REQUESTS.md`.

## Profile

- Drei Profile: **Beginner**, **Intermediate**, **Expert** (`ProfileId = 'beginner' | 'intermediate' | 'expert'`). Jedes Profil hat eigene Trefferfenster (`TimingWindows`: Perfect, Good, Miss).
- Defaults:

  | Profil | Perfect | Good | Miss |
  | ------ | ------- | ---- | ---- |
  | Beginner | ±45 ms | ±90 ms | ±140 ms |
  | Intermediate | ±30 ms | ±60 ms | ±100 ms |
  | Expert | ±18 ms | ±35 ms | ±70 ms |

- Ein Profil ist immer aktiv; Default ist Intermediate. Der Judge, das Hand-Meter und alles, was heute `settings.windows` liest, nutzt die Fenster des aktiven Profils.
- Das Miss-Fenster wird wie bisher auf die halbe Lücke zur Nachbarnote begrenzt.

## Einstellungen

- `Settings` bekommt `profile: ProfileId` (aktives Profil) und `profiles: Record<ProfileId, TimingWindows>`; `windows` entfällt. `Settings.formatVersion` 4.
- Migration von v3: Die gespeicherten `windows` werden die Fenster von Intermediate (die alten Highscores werden Intermediate zugeordnet und wurden mit diesen Fenstern gespielt). Beginner und Expert bekommen die Defaults. `profile` = Intermediate.
- Settings → Timing windows zeigt die Fenster aller drei Profile (je Profil Perfect, Good, Miss), alle einstellbar. Der Settings-Reset setzt sie auf die Defaults zurück.
- Ändert man die Fenster eines Profils, bleiben dessen Highscores erhalten.

## Umschalter im Header

- Im Header (bei `header-tools`) ein Umschalter mit drei Segmenten: Beginner, Intermediate, Expert. Das aktive Profil ist hervorgehoben. Ein Klick wechselt das Profil und speichert es in den Settings.
- Jedes Segment zeigt unter dem Namen zwei Werte des Profils:
  - **Ø Accuracy**: der Mittelwert der Accuracy-Highscores (`highscore`) aller Patterns und Songs, die auf dem Profil mindestens einmal gespielt wurden, z. B. „Ø 87 %“.
  - **Ø Challenge**: der Mittelwert des Tempos (`maxBpm`) der Challenge-Highscores (`challengeHighscore`) aller Patterns und Songs mit Challenge-Highscore auf dem Profil, z. B. „Ø 132 BPM“. Dazu gehören auch die Einträge, die eine Song-Challenge für ihre Patterns ableitet.
  - Ohne Highscore steht „–“.
- Während eines Laufs ist der Umschalter gesperrt (sichtbar, aber nicht klickbar). Der Lauf nutzt das Profil, das beim Start aktiv war.
- Auf schmalen Bildschirmen (FR-13) darf der Umschalter umbrechen oder auf die Kürzel B / I / E schrumpfen, die Werte bleiben sichtbar.

## Highscores pro Profil

- `RunRecord` bekommt `profile: ProfileId`. `RunRecord.formatVersion` 3. `migrateRun`: Läufe mit Version 1 oder 2 bekommen Intermediate (v1 verliert wie bisher sein Challenge-Ergebnis).
- Das Score-Book enthält nur die Läufe des aktiven Profils. Wechselt man das Profil, zeigen Startseite, Score-Historie, Tier, Diagramm, Anzahl der Versuche, Challenge-Bests und die Highscore-Hinweise (FR-19) nur Ergebnisse dieses Profils. Wechselt man zurück, sind die Ergebnisse des vorherigen Profils wieder da.
- Die Durchschnitte im Header werden für alle drei Profile berechnet, nicht nur für das aktive.
- Das Ergebnis eines Laufs nennt das Profil (z. B. „Expert“ neben Tempo und Modus).

## Core

- Fenster-Defaults, Profil-Liste und die Durchschnitte gehören in `src/core/` (z. B. `profiles.ts` mit Test): `profileAverages(runs, profile)` → `{ accuracy: number | null; challengeBpm: number | null }`, aufgebaut auf `buildScoreBook`, `highscore` und `challengeHighscore`.
- Tests: Migration von Settings v3 und RunRecord v1/v2, Filter nach Profil, Durchschnitte (inkl. leerer Profile und von Songs abgeleiteter Challenge-Einträge).
