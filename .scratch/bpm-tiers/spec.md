# Spec: BPM-Highscores farblich nach Tempo einstufen

Status: done

Quelle: FR-21 in `FEATURE-REQUESTS.md`.

## Lösung

Challenge-Highscores (BPM) bekommen dieselben Farben wie das Tier-Ranking der Accuracy.

- **Stufen** (`BPM_TIER_MIN` / `bpmTier` in `src/core/summary.ts`): ab 130 BPM = S, ab 110 = A, ab 90 = B, darunter C. Gerundet wird wie in der Anzeige (89,6 BPM zählt als 90).
- Feste Stufen, kein Verlauf. Gleiche Grenzen für alle Schwierigkeits-Profile und alle Rudiments.
- **Eingefärbt** (CSS-Klassen `tier-S` … `tier-C`):
  - Library: „▲125“ neben dem besten Tier.
  - Detailansicht: „Challenge highscore ▲ …“.
  - Ergebnis: „Highest level passed“.
  - Profil-Umschalter im Header: Ø Accuracy in der Tier-Farbe (`tierFor`), Ø Challenge-BPM nach `bpmTier`.

### Offen für später

- Eigene Grenzen je Rudiment (ein Paradiddle bei 110 ist schwerer als ein Single Stroke Roll bei 110).
