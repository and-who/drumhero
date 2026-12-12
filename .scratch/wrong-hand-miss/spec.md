# Spec: „Wrong hand“ wird zum Miss

Status: done

Quelle: FR-22 in `FEATURE-REQUESTS.md`.

## Lösung

Die eigene Bewertung „Wrong hand“ entfällt (`Grade` = `perfect | good | miss`).

- Ein Schlag, der einer Note der anderen Hand zugeordnet wird, ist ein Miss (`Judge.onHit`). Er verbraucht die Note wie bisher.
- Sein Offset wird nicht gespeichert (`offsetMs: null`): Er ist das Timing der anderen Hand und würde Hand-Meter, Hand-Timing im Ergebnis und Tempo-Messung verfälschen.
- Combo und Hand-Meter behandeln ihn wie jeden Miss (vorher eigene, mildere Gewichte).
- Ergebnis, Timeline und Renderer zeigen nur noch Perfect, Good, Miss.
- **Gespeicherte Läufe:** `RunRecord` hat jetzt `formatVersion: 4`. Beim Laden (`migrateRun`) werden `wrongHand`-Bewertungen zu Miss ohne Offset, und `summary.counts.wrongHand` wird zu `miss` addiert. Accuracy und Tier bleiben unverändert (beide zählten 0 Punkte).

### Nicht enthalten

- Die Zuordnung der Schläge zu Noten bleibt wie sie ist (nächste offene Note, bei Gleichstand die der richtigen Hand). Wer leicht daneben liegt, kann also weiterhin die Nachbarnote der anderen Hand treffen, die dann als Miss zählt.
