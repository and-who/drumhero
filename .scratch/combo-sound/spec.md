# Spec: Combo-Sound

Status: done

Quelle: FR-11 in `FEATURE-REQUESTS.md`. Baut auf FR-05 (`.scratch/combo-mode/spec.md`) auf.

## Lösung

Die Combo wird nicht nur gezeigt, sondern auch gehört: Unter dem Spiel baut sich ein Drone auf, und die eigenen Schläge bekommen Hall.

### Drone

- Ein offener A-Akkord in langem Hall, Stimmen kommen mit der Combo dazu (`comboDrone` in `src/core/combo.ts`):
  - Grundton A1 ab Level 0,1, Quinte E2 ab 0,35, Oktave A2 ab 0,6, hoher Schimmer E5 ab 0,85.
  - Jede Stimme blendet über 0,15 Level ein. Ein Miss senkt das Level, Stimmen fallen wieder weg.
- Ein Tiefpass öffnet sich mit dem Level (160 Hz → 2,4 kHz, exponentiell), der Drone wird heller. Ein langsamer LFO (0,07 Hz) bewegt den Filter.
- Klang (`src/platform/audio.ts`): Pro Stimme zwei gegeneinander verstimmte Oszillatoren (±7 Cent, Sägezahn; Schimmer: Dreieck), dazu ein eigener Faltungshall mit 6 s Nachklang. Der Drone geht nur zu 35 % trocken raus, der Rest ist Hall.
- Stimmen und Filter schwellen langsam an (Zeitkonstante 2 s) und fallen nach einem Miss schneller ab (0,8 s).
- **Zweite Stufe – Sitar:** Ab Level 0,7 (voll ab 0,85) kommt eine gezupfte Saite auf der Quinte dazu (E4), auf jedem Takt-Einsatz (Downbeat-Klick) angeschlagen.
  - Synthetisch per Karplus-Strong mit einseitiger Begrenzung als Schnarr-Effekt (wie der Jawari-Steg einer Sitar), dazu eine leisere Saite eine Oktave höher als Resonanzsaite. Etwa 3 s Abklingzeit.
  - Umgeht den Tiefpass des Drones, geht nur zu 40 % trocken raus und voll in den langen Hall.
- Pause, Sprung und Ende blenden Drone und Sitar langsam aus (Zeitkonstante 1,2 s), der Hall klingt nach. Nach dem Count-in baut er sich mit der aktuellen Combo wieder auf.
- Läuft über den Lautstärkeregler „Hit“.

### Hall auf den Schlägen

- Unter Level 0,1 bleibt der Schlag trocken. Darüber steigt der Hall-Anteil linear bis 0,6 bei vollem Meter (`comboReverb`). Faltungshall mit 1,8 s Nachklang und 12 ms Pre-Delay.
- Nur Schläge im Spiel. Sound-Vorschau, Pad-Einstellungen und Pad-Navigation bleiben trocken. Klick, Preview-Sound und Musik bekommen keinen Hall.

### Allgemein

- Die Session führt die Combo selbst mit (aus den Judgements), der Renderer weiterhin seine eigene für Meter und Effekte.
- Ist der Combo-Modus aus, gibt es weder Drone noch Hall.
