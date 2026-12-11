# Spec: Klick-Raster (Viertel, Achtel, Sechzehntel)

Status: done

Quelle: FR-06 in `FEATURE-REQUESTS.md`.

## Lösung

- **Setting:** `clickGrid` (Settings → Sound, „Click“) ersetzt die Checkbox `clickSubdivision`. Werte:
  - `quarter` – „Quarter notes“ (Default, wie bisher ohne Subdivisions)
  - `eighth` – „8th notes“
  - `sixteenth` – „16th notes“
  - `pattern` – „Pattern grid“: folgt der Unterteilung des Patterns (z. B. Triolen), wie bisher mit Subdivisions
- Achtel und Sechzehntel klicken fest im gewählten Raster, unabhängig vom Pattern. Downbeat und Beats klingen wie bisher, die Zwischenklicks nutzen den leisen Subdivision-Klick.
- Das Raster gilt auch für den Count-in. Bei Songs mit eigener Musik klickt weiterhin nur der Count-in.
- **Logik:** `src/core/clickGrid.ts` (`clicksPerBeat`), genutzt vom Sequencer.
- **Migration:** Gespeichertes `clickSubdivision: true` wird zu `pattern`, sonst `quarter` (`migrateClickGrid`, aufgerufen in `loadSettings`).
