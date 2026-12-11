# Spec: Größere Minimap, Fortschrittsanzeige und Transport-Buttons

Status: done

Quelle: FR-02 in `FEATURE-REQUESTS.md`. Die Entscheidungen vom 2026-12-11 stehen dort.

## Lösung

- **Minimap:** bis 460 px breit (vorher 320 px). Der aktuelle Takt ist vergrößert (Spurhöhe 26 statt 10 px) und eingerahmt. Ein Playhead zeigt die Position im Takt, der gespielte Teil ist hinterlegt. Im Kopf stehen „Bar n / total“ und ein Fortschrittsbalken.
- **Pause / Resume und Restart:** zwei Buttons über der Minimap. Pause verwirft alle noch nicht gewerteten Noten (`Judge.dropPending`), sie zählen also nicht als Miss. Resume setzt am Anfang des pausierten Takts fort, mit Count-in. Restart startet den Lauf neu, der bisherige Lauf wird nicht gespeichert.
- **Springen:** Ein Klick auf einen Takt in der Minimap startet dort mit Count-in, im Lauf und in der Pause. Bei Endlos-Läufen geht jeder Takt, der in der Minimap schon zu sehen ist.
- **Seite verborgen:** Der Lauf pausiert jetzt, statt abzubrechen.

## Umsetzung

- Der `Sequencer` kann ab einem beliebigen Takt starten (`fromBar`, `firstIndex`). Taktnummern, Tempo-Rampe und Länge bleiben die des ganzen Laufs.
- Die `GameSession` spielt in **Segmenten**: Der Start, jedes Resume und jeder Sprung beginnt ein neues Segment mit eigenem Count-in. Notenindizes laufen über alle Segmente weiter.
- Die Minimap zeigt die Timeline des Laufs ohne Unterbrechung. Gespielte Noten werden ihr über `timelineIndex` zugeordnet. Ein wiederholter Takt zeigt seine letzte Wertung.
- **Wertung:** Jede gespielte Note zählt, auch wenn ein Takt wiederholt wurde. Die Ergebnis-Timeline legt mehrfach gespielte Takte übereinander.
- **Mitlaufende Songs (MP3):** Laut Entscheidung nicht Teil des Features. Weil Songs ein festes Tempo haben, startet die Musik nach Resume oder Sprung trotzdem an der passenden Stelle (`playMusic` mit Offset). Das ist nicht weiter getestet.
