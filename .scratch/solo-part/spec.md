# Spec: Solo-Part im Song-Builder

Status: done

Quelle: FR-23 in `FEATURE-REQUESTS.md`.

## Lösung

Ein Song kann einen Solo-Takt enthalten: einen Takt ohne Noten, in dem man frei spielt und nichts gewertet wird. Er dient als Übergang (wie ein Fill), der den nächsten Part einläutet.

- **Modell:** ein Part mit `patternId: 'solo'` (`SOLO_PART_ID` in `src/core/model.ts`). Kein eigenes Pattern in der Library, kein neues Speicherformat.
- **Länge:** immer genau ein Takt in der Taktart des Songs, immer `repeats: 1`. `addPart` fügt kein Solo direkt nach einem Solo ein, `setRepeats` ändert ein Solo nicht.
- **Validierung:** Ein Song braucht mindestens einen Part außer Solos („A song needs at least one pattern besides solos.“), ein gespeichertes Solo mit `repeats` ≠ 1 ist ungültig. Damit gibt es auch keine Challenge nur aus Solos.
- **Song-Aufbau** (`buildSongPattern`): Der Solo-Takt ist eine Section „Solo“ ohne Noten. Er zählt nicht in die Click-Unterteilung. Fehlermeldungen nennen weiter die Part-Nummer inklusive Solos.
- **Wertung:** Ohne Noten gibt es nichts zu bewerten. Accuracy, Combo, Hand-Meter und Takt-Statistik bleiben im Solo unverändert.
- **Anzeige:**
  - Lanes: Der Solo-Takt ist über beide Lanes eingefärbt (Theme-Farbe `--game-accent-ring`), „SOLO“ läuft groß mit (`drawSoloSpans`, Daten aus `Sequencer.soloSpans`).
  - Part-Marker, Ankündigung („Next: Solo“) und Minimap nennen ihn wie jeden Part.
  - Song-Builder: Eintrag „+ Solo“ unter „Transitions“, Solo-Zeilen gestrichelt und ohne Wiederholungsregler. Song-Übersicht: „Solo · 1 bar · not judged“.
- **Challenge** (`Challenge.startLevel`): Ein Solo ist eine eigene Stufe. Sobald sie beginnt, steht der nächste Level fest und wird ab dem Solo-Start angekündigt. Nach dem einen Takt geht es weiter, ohne Accuracy-Schwelle. Ein Solo zählt nicht als geschafftes Level und für keinen Highscore. Ist das Solo die letzte Stufe, geht es danach mit der ersten Stufe schneller weiter.
