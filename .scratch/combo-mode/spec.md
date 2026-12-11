# Spec: Combo-Modus

Status: done

Quelle: FR-05 in `FEATURE-REQUESTS.md`.

## Lösung

- **Setting:** `comboMode` (Settings → Display, „Combo mode“), per Default an.
- **Combo-Meter** (`src/core/combo.ts`): Level 0..1. Perfect +0,05 (etwa 20 Perfects in Folge füllen ihn), Good −0,03, Wrong hand −0,2, Miss −0,35. Dazu die Zahl der Perfects in Folge (Streak). Pause und Sprünge behalten die Combo.
- **Intensität:** Unter Level 0,1 gibt es keine Effekte. Darüber ist die Intensität = Level × (0,35 Grundglühen + 0,65 Puls, der auf jeder Ziel-Note startet – wenn sie die Trefferlinie erreicht – und bis zur nächsten abklingt, höchstens über einen Beat). Im Count-in und in der Pause bleibt nur das Grundglühen.
- **Effekte:**
  - Canvas: Lane-Ränder leuchten in der Handfarbe, die Hit-Line wird dicker und glüht stärker.
  - Seite: Der Renderer setzt `--combo-pulse` auf `.game`. Daran hängen die Borders der Transport-Buttons und der Lautstärkeregler sowie ein Glühen am Bildschirmrand.
- Der Meter selbst ist ein waagerechter Balken unten in der rechten Spalte, unter dem Tempo-Panel (vorher senkrecht am rechten Rand, siehe `.scratch/combo-meter-right/spec.md` und `.scratch/tempo-measurement/spec.md`).
- Ist der Modus aus, gibt es weder Meter noch Effekte.
