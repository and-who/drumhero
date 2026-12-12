# Spec: Pattern-Wechsel in der Minimap

Status: done

Quelle: FR-24 in `FEATURE-REQUESTS.md`. Ergänzt die Part-Marker auf den Lanes (FR-08).

## Lösung

Die Minimap zeigt, wo ein neuer Part beginnt und wie er heißt.

- **Daten:** `Timeline.partStarts(bar)` (`src/ui/session.ts`) liefert die Part-Anfänge eines erzeugten Takts mit Position (0..1) und Namen (`Sequencer.partStarts`). Pro Takt einmal berechnet und gecacht, denn erzeugte Takte ändern sich nicht.
- `Sequencer.partStarts` schaut nur auf den gefragten Takt. Eine Abfrage bis zum Taktende (`patternMarkers(start, end)`) würde in der Challenge schon den nächsten Takt planen; weil die Minimap jeden neuen Takt abfragt, liefe die Planung dann bis zu 24 Takte voraus, und ein geschafftes Level würde erst viel später (scheinbar unverdient) wirksam.
- **Was markiert wird:** neue Parts eines Songs (auch der erste) und Stufen einer Challenge mit mehreren Stufen. Nicht markiert: Wiederholungen eines Parts, Durchläufe eines einzelnen Patterns, reine Tempowechsel.
- **Darstellung** (`drawMinimapPartStarts`): eine Linie über die ganze Zeile an der Oberkante des Takts (bzw. senkrecht durch die Spuren, wenn der Part mitten im Takt beginnt), am rechten Ende eine Pille „▶ Name“ in Textfarbe. Wird nach den Zeilen gezeichnet, damit die nächste Zeile sie nicht verdeckt.
- **Challenge:** Wie bisher zeigt die Minimap nur geplante Takte, ein Wechsel erscheint also erst, wenn er feststeht.
- Solo-Parts (FR-23) erscheinen als „▶ Solo“ vor einem leeren Takt.
