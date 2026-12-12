# Feature-Requests

Sammelstelle für Ideen und Wünsche, bevor sie ausgearbeitet werden. Ein Eintrag hier ist noch kein Auftrag: Erst wenn ein Request angenommen ist, bekommt er unter `.scratch/<feature-slug>/` eine `spec.md` und Issues (siehe `docs/agents/issue-tracker.md`).

## So wird ein Request erfasst

Neue Einträge unten unter **Offen** anhängen, nach dieser Vorlage:

```markdown
### FR-NN: Kurzer Titel

Status: needs-triage
Eingereicht: JJJJ-MM-TT

**Was:** Was soll möglich sein?
**Warum:** Welches Problem löst es, wem hilft es?
**Notizen:** Ideen, offene Fragen, Links (optional)
```

`Status` nutzt die Triage-Labels aus `docs/agents/triage-labels.md`: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`.

Sobald ein Request umgesetzt wird, wandert er nach **Übernommen** mit Verweis auf seinen Ordner in `.scratch/`. Abgelehnte Requests (`wontfix`) wandern mit kurzer Begründung nach **Verworfen**.

## Offen

### FR-10: Metronom zeitweise ausblenden (innere Uhr trainieren)

Status: needs-triage
Eingereicht: 2026-12-11

**Was:** Ein Übungsmodus, in dem der Klick zeitweise stumm ist, z. B. 2 Takte mit Klick und 2 Takte ohne, im Wechsel (Verhältnis einstellbar, optional später auch die Noten ausblenden). Die Tempo-Messung (FR-09) zeigt, wie weit man in den stummen Takten wegdriftet, getrennt nach Takten mit und ohne Klick.
**Warum:** Mit durchgehendem Klick hängt man sich ans Metronom. Ohne Klick merkt man erst, ob man das Tempo selbst halten kann. Das ist eine klassische Übung für Timing und Tempogefühl.
**Notizen:**
- Driftet man ohne Klick weiter als das Trefferfenster, ordnet der Judge die Schläge heute der falschen Note zu oder ignoriert sie. Optionen: Soll-Zeiten mit dem geschätzten Spieltempo mitführen (die Zuordnung folgt dem Spieler), oder nach dem Lauf per Dynamic Time Warping ans Pattern ausrichten.
- Bewertung in stummen Takten: wie heute gegen das Raster (streng) oder nur Tempo und Gleichmäßigkeit (nachsichtig)?
- Anzeige: Tempokurve mit markierten stummen Abschnitten, „Drift ohne Klick: −3,2 %“.
- Zusammenspiel mit der Click-Grid-Einstellung (FR-06), Songs (bringen eigene Musik mit) und dem Endlos-Modus mit Tempo-Rampe.

## Übernommen

| ID | Titel | Spec |
| -- | ----- | ---- |
| FR-01 | Preview-Sound für Soll-Hits mit eigenem Lautstärkeregler | [.scratch/preview-sound/spec.md](.scratch/preview-sound/spec.md) |
| FR-02 | Größere Minimap mit vergrößertem aktuellem Pattern, Fortschrittsanzeige und Transport-Buttons | [.scratch/minimap-transport/spec.md](.scratch/minimap-transport/spec.md) |
| FR-03 | Eigene Sounds pro Pad | [.scratch/pad-sounds/spec.md](.scratch/pad-sounds/spec.md) |
| FR-04 | Hand-Meter größer darstellen | [.scratch/hand-meter-size/spec.md](.scratch/hand-meter-size/spec.md) |
| FR-05 | Combo-Modus: Combo-Meter, das mit Perfects steigt und die Seite im Beat pulsieren lässt | [.scratch/combo-mode/spec.md](.scratch/combo-mode/spec.md) |
| FR-06 | Klick wahlweise in Vierteln, Achteln oder Sechzehnteln | [.scratch/click-grid/spec.md](.scratch/click-grid/spec.md) |
| FR-07 | Combo-Meter an den rechten Rand und größer | [.scratch/combo-meter-right/spec.md](.scratch/combo-meter-right/spec.md) |
| FR-08 | Marker auf den Lanes, wo das nächste Pattern beginnt | [.scratch/pattern-markers/spec.md](.scratch/pattern-markers/spec.md) |
| FR-09 | Tempo-Messung unabhängig vom Pattern (live neben dem Combo-Meter und im Ergebnis) | [.scratch/tempo-measurement/spec.md](.scratch/tempo-measurement/spec.md) |
| FR-11 | Combo-Sound: Mit steigender Combo baut sich ein Drone in langem Hall auf (zweite Stufe: Sitar auf der Quinte), die Schläge bekommen Hall | [.scratch/combo-sound/spec.md](.scratch/combo-sound/spec.md) |
| FR-12 | Sound kommt vom Theme statt pro Pad (Schlag, Drone und Zupfton je Theme), Settings-Reset, Theme Indie entfällt | [.scratch/theme-sounds/spec.md](.scratch/theme-sounds/spec.md) |
| FR-13 | Mobile- und Touch-Optimierung (Touch-Flächen für L und R, Layout für kleine Bildschirme) | [.scratch/mobile-touch/spec.md](.scratch/mobile-touch/spec.md) |
| FR-14 | Challenge-Modus: Pattern und Tempo steigen mit gehaltener Accuracy, fallen bei schlechter | [.scratch/challenge-mode/spec.md](.scratch/challenge-mode/spec.md) |
| FR-15 | Pattern- und Tempowechsel ankündigen (Text, der bis zum Wechsel anschwillt) | [.scratch/challenge-mode/spec.md](.scratch/challenge-mode/spec.md) |
| FR-16 | Schlag-Sound bei jedem Treffer leicht zufällig verstimmen | [.scratch/hit-detune/spec.md](.scratch/hit-detune/spec.md) |
| FR-17 | Button „Stop challenge“ in der Leiste oben, nur in der Challenge und statt Pause hervorgehoben | [.scratch/challenge-mode/spec.md](.scratch/challenge-mode/spec.md) |
| FR-18 | Challenge-Highscore nur für geschaffte Level, Song-Challenge zählt auch für die Patterns | [.scratch/challenge-highscore/spec.md](.scratch/challenge-highscore/spec.md) |
| FR-19 | „New highscore“ einblenden: live bei neuem Challenge-Highscore, fest neben dem Tier bei besserem Tier | [.scratch/challenge-highscore/spec.md](.scratch/challenge-highscore/spec.md) |
| FR-20 | Schwierigkeits-Profile (Beginner, Intermediate, Expert) im Header mit eigenen Trefferfenstern und Highscores, Ø Accuracy und Ø Challenge-BPM je Profil | [.scratch/difficulty-profiles/spec.md](.scratch/difficulty-profiles/spec.md) |
| FR-21 | BPM-Highscores in den Tier-Farben (unter 90 C, ab 90 B, ab 110 A, ab 130 S), auch die Ø-Werte im Profil-Umschalter | [.scratch/bpm-tiers/spec.md](.scratch/bpm-tiers/spec.md) |
| FR-22 | „Wrong hand“ abschaffen, stattdessen Miss | [.scratch/wrong-hand-miss/spec.md](.scratch/wrong-hand-miss/spec.md) |
| FR-23 | Solo-Part im Song-Builder: ein Takt frei spielen ohne Wertung, in der Challenge geht es danach direkt weiter | [.scratch/solo-part/spec.md](.scratch/solo-part/spec.md) |
| FR-24 | Pattern-Wechsel in der Minimap mit Trenner und Namen | [.scratch/minimap-part-markers/spec.md](.scratch/minimap-part-markers/spec.md) |
| FR-25 | Dritte Combo-Stufe (große Terz mit eigenem Instrument je Theme) und dezentes Sechzehntel-Ping-Pong-Delay | [.scratch/combo-third-stage/spec.md](.scratch/combo-third-stage/spec.md) |
| FR-26 | Challenge: Solos aus dem Song ignorieren, stattdessen vor jedem Pattern-Wechsel ein Solo-Takt | [.scratch/solo-part/spec.md](.scratch/solo-part/spec.md) |
| FR-27 | Solos im Song-Builder wiederholbar wie jeder andere Part | [.scratch/solo-part/spec.md](.scratch/solo-part/spec.md) |

## Verworfen

| ID | Titel | Begründung |
| -- | ----- | ---------- |
|    |       |            |
