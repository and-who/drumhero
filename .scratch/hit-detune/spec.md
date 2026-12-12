# Spec: Schlag-Sound leicht zufällig verstimmen

Status: done

Quelle: FR-16 in `FEATURE-REQUESTS.md`.

## Lösung

Jeder gespielte Schlag wird um einen zufälligen Betrag von bis zu ±30 Cent verstimmt (`HIT_DETUNE_CENTS` in `src/platform/audio.ts`). So klingen schnelle Rudiments nicht mehr wie ein Maschinengewehr aus identischen Samples.

- Die Verstimmung wird pro Schlag einmal gewürfelt und gilt für Ton- und Rauschanteil gleichermaßen (`detune` der `AudioBufferSourceNode`). Die Filterfrequenz des Rauschanteils wandert im selben Verhältnis mit.
- Gleichverteilt, unabhängig von Hand, Akzent und Theme. Ein Wert für alle Themes, keine Einstellung.
- Gilt auch für den Probe-Schlag beim Theme-Wechsel, da er denselben Schlag-Sound nutzt.

### Nicht enthalten

- Klick und Preview-Sound der Soll-Hits bleiben exakt gestimmt, sie sind Referenz und sollen neutral bleiben.
- Keine Variation der Lautstärke, keine unterschiedliche Stimmung für L und R.
