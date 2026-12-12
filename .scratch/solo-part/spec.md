# Spec: Solo-Part im Song-Builder

Status: done

Quelle: FR-23 in `FEATURE-REQUESTS.md`.

## Lösung

Ein Song kann einen Solo-Takt enthalten: einen Takt ohne Noten, in dem man frei spielt und nichts gewertet wird. Er dient als Übergang (wie ein Fill), der den nächsten Part einläutet.

- **Modell:** ein Part mit `patternId: 'solo'` (`SOLO_PART_ID` in `src/core/model.ts`). Kein eigenes Pattern in der Library, kein neues Speicherformat.
- **Länge** (FR-27): ein Takt in der Taktart des Songs, wiederholbar wie jeder andere Part (`repeats` 1 bis `MAX_REPEATS`). `addPart` hängt ein Solo nach einem Solo als weitere Wiederholung an, `setRepeats` gilt auch für Solos.
- **Validierung:** Ein Song braucht mindestens einen Part außer Solos („A song needs at least one pattern besides solos.“). Damit gibt es auch keine Challenge nur aus Solos.
- **Song-Aufbau** (`buildSongPattern`): Jede Wiederholung des Solos ist eine Section „Solo“ ohne Noten. Er zählt nicht in die Click-Unterteilung. Fehlermeldungen nennen weiter die Part-Nummer inklusive Solos.
- **Wertung:** Ohne Noten gibt es nichts zu bewerten. Accuracy, Combo, Hand-Meter und Takt-Statistik bleiben im Solo unverändert.
- **Anzeige:**
  - Lanes: Der Solo-Takt ist über beide Lanes eingefärbt (Theme-Farbe `--game-accent-ring`), „SOLO“ läuft groß mit (`drawSoloSpans`, Daten aus `Sequencer.soloSpans`).
  - Part-Marker, Ankündigung („Next: Solo“) und Minimap nennen ihn wie jeden Part.
  - Song-Builder: Eintrag „+ Solo“ unter „Transitions“, Solo-Zeilen gestrichelt, mit Wiederholungsregler wie die anderen Parts. Song-Übersicht: „Solo · × 2 · 1 bar · not judged“.
- **Challenge** (FR-26, `Challenge.planNext`): Solos aus dem Song werden ignoriert, sie sind keine Stufen (`challengeStages`). Stattdessen kommt vor jedem Stufenwechsel ein Solo-Takt: zwischen dem Ende des alten und dem Anfang des neuen Patterns, auch beim Neustart mit der ersten Stufe und höherem Tempo.
  - Das Solo läuft noch auf dem alten Level (Stufe und Tempo), der neue Level folgt direkt danach. Angekündigt wird erst „Solo“, ab dem Solo-Start dann der neue Level.
  - Kein Solo, wenn sich nur das Tempo ändert: bei nur einer Stufe und beim manuellen Tempowechsel.
  - Ein Solo zählt nicht als geschafftes Level und für keinen Highscore.
