# Spec: Tempo-Messung unabhängig vom Pattern

Status: done

Quelle: FR-09 in `FEATURE-REQUESTS.md`.

## Lösung

- **Messprinzip** (`src/core/tempoFit.ts`): Jeder bewertete Schlag ist ein Punkt (Soll-Zeit der Note, Offset). Durch die Offsets über die Zeit wird eine Gerade gelegt (kleinste Quadrate, einmal ohne Ausreißer > 2,5 σ neu gerechnet). Weil nur die Soll-Zeiten zählen, ist das Pattern egal: Pausen, Triolen und gemischte Unterteilungen funktionieren gleich.
  - **Steigung** → Tempo: Werden die Offsets mit der Zeit größer, spielt man langsamer als der Klick. Abweichung in % = 1 / (1 + Steigung[ms/s] / 1000) − 1. Positiv heißt eilen, negativ schleppen.
  - **Achsenabschnitt** → konstanter Offset (früh/spät, auch Latenz). Er verfälscht das Tempo nicht.
  - **Residuen** → Streuung um das eigene Tempo (Gleichmäßigkeit).
- Eine Messung braucht mindestens 6 Schläge, verteilt über mindestens 2 Beats.
- **Live** (`src/ui/renderer.ts`): Eine rechte Spalte spiegelt die Minimap (gleiche Breite, bis 460 px). Oben das Tempo-Panel, darunter der Combo-Meter als waagerechter Balken. Ist der Combo-Modus aus, nimmt das Tempo-Panel die ganze Spalte ein; ist kein Platz, wird die Spalte nicht gezeichnet. Das Panel zeigt in großer Schrift:
  - die Abweichung in % über die letzten 8 Beats. Unter 1 % ist sie grün („steady“), unter 3 % gelb, darüber rot,
  - das gespielte Tempo in BPM und „rushing“ oder „dragging“,
  - einen Graphen der Abweichung über die letzten 16 Beats (oben schneller, unten langsamer, Skala ±5 %, Bänder für ±1 % und ±3 %),
  - Offset und Streuung.
- **Ergebnis** (`summarize` → `RunSummary.tempo`, optional, ältere Runs haben es nicht): das Tempo über den ganzen Lauf (bei festem Tempo auch in BPM), die Spanne der laufenden Messung (langsamste bis schnellste Stelle) und die Streuung um das Tempo.
- **Tempo-Graph im Ergebnis** (`src/ui/ResultTempo.tsx`, Daten aus `tempoCurve`): die laufende Messung über den ganzen Lauf, x-Achse in Takten (bündig mit der Timeline darunter), Skala ±5 % bis ±15 % je nach Ausschlag, Bänder für ±1 % und ±3 %. Wird aus den gespeicherten Judgements berechnet, nicht persistiert.

## Grenzen

- Gemessen wird nur, was der Judge einer Note zuordnet. Wer weiter als das Trefferfenster wegdriftet (`missMs`, höchstens die halbe Lücke zur Nachbarnote), dessen Schläge werden ignoriert oder der falschen Note zugeordnet. Mit Klick und scrollenden Noten kommt das selten vor. Für Übungen ohne Klick siehe FR-10.
