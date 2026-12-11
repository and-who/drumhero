# Spec: Hand-Meter größer

Status: done

Quelle: FR-04 in `FEATURE-REQUESTS.md`.

## Lösung

- Die Meter sind 30 px breit (vorher 14 px) und haben eine halbe Höhe von bis zu 160 px (vorher 110 px). Marker, Perfect-Glow und Beschriftungen sind ebenfalls größer. Eine Mittellinie markiert „on time“.
- Unter der Hit-Linie ist nur etwa 80 px Platz. Die Skala sitzt deshalb nur auf der Hit-Linie, solange sie darunter passt, und rutscht sonst so weit nach oben, dass sie ganz auf den Bildschirm passt.
- **Platz mit FR-02:** Für den linken Meter samt Beschriftung sind 100 px zwischen Minimap und Lane reserviert (`METER_SPACE`). Die Minimap nimmt den Rest bis 460 px. Die Tempo-Marker-Beschriftung rechts sitzt jetzt neben dem rechten Meter.
