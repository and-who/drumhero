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

Zurzeit keine.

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

## Verworfen

| ID | Titel | Begründung |
| -- | ----- | ---------- |
|    |       |            |
