# Spec: Pattern-Marker auf den Lanes

Status: done

Quelle: FR-08 in `FEATURE-REQUESTS.md`.

## Lösung

- Auf den Lanes läuft an jedem Pattern-Anfang eine Linie mit den Noten nach unten, damit man sieht, wann das nächste Pattern beginnt.
- **Composed Songs:** `buildSongPattern` legt `sections` im Pattern ab (Start in Beats, Name, Wiederholung). Wo ein neuer Part beginnt, ist die Linie kräftig und mit „▶ Name“ beschriftet. Bei Wiederholungen ist sie dünn und mit „2/4“ usw. beschriftet.
- **Einzelne Patterns:** eine dünne Linie ohne Beschriftung an jedem Zyklusanfang.
- Im Count-in gibt es keine Marker.
- **Logik:** `Sequencer.patternMarkers(from, to)` rechnet die Marker auf die Uhr um (berücksichtigt Tempo-Rampen). Die Session gibt die Marker des sichtbaren Fensters im Frame mit (`patternMarkers`), der Renderer zeichnet sie (`drawPatternMarkers`).
