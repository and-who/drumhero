# Spec: Dritte Combo-Stufe (Terz) und Ping-Pong-Delay

Status: done

Quelle: FR-25 in `FEATURE-REQUESTS.md`. Baut auf FR-11 und FR-12 auf (`.scratch/combo-sound/spec.md`, `.scratch/theme-sounds/spec.md`).

## Lösung

### Dritte Stufe: Terz

- **Auslöser:** Das Combo-Meter war 2 Takte am Stück voll (`THIRD_STAGE_BARS`). Die Session zählt die Takte mit vollem Meter im Tempo mit (`updateFullBars` in `src/core/combo.ts`). Jeder Abfall des Meters setzt den Zähler zurück, dann fällt die Terz wieder weg. Pausen zählen nicht mit.
- **Ton:** große Terz zum A-Akkord, C♯4 (277,18 Hz, `THIRD_FREQ`), eine Oktave über der Lage des Drones.
- **Instrument pro Theme** (`ThirdSpec` in `src/platform/themeSounds.ts`): zwei leicht verstimmte Oszillatoren mit Vibrato durch einen Tiefpass, durchgehend klingend wie der Drone und leise darunter. Techno: Square-Pad. Metal: Leadgitarre mit breitem Vibrato. Dark Pop: Streicher. Jazz: Flöte. Psychedelic: Bansuri. Synthwave: Square-Lead. Reggae: Orgel mit Leslie. Punk: Feedback-Gitarre. Chiptune: 8-Bit-Lead.
- Geht am Drone-Tiefpass vorbei, nur zum Teil trocken raus und voll in den langen Hall. Schwillt ein wie die Drone-Stimmen (2 s) und fällt schneller ab (0,8 s). Pause, Sprung und Ende blenden sie mit dem Drone aus.

### Delay auf den Schlägen

- Sechzehntel-Ping-Pong im Tempo (`setEchoTime`, von der Session bei jedem Tick gesetzt): erste Wiederholung ein Sechzehntel später links, die nächste ein weiteres Sechzehntel später rechts, danach leiser im Wechsel weiter (Rückkopplung 0,35).
- Sehr leise (Send 0,12, `comboEcho`) und gefiltert (Tiefpass 2,5 kHz), damit es das Timing-Gefühl nicht stört.
- Nur bei vollem Combo-Meter, nur für Schläge im Spiel (wie der Hall).
