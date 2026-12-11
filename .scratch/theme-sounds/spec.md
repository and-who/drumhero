# Spec: Sound kommt vom Theme

Status: done

Quelle: FR-12 in `FEATURE-REQUESTS.md`. Löst FR-03 (`.scratch/pad-sounds/spec.md`) ab und ändert die Klänge aus FR-11 (`.scratch/combo-sound/spec.md`).

## Lösung

Es gibt keine Sounds pro Taste, Pad oder Mikrofon mehr. Das Theme bestimmt den Klang: einen Schlag-Sound für alle Eingaben, den Combo-Drone und den Zupfton auf der Quinte (zweite Drone-Stufe).

### Sounds pro Theme

Alle Klänge sind synthetisiert (`src/platform/themeSounds.ts`, `THEME_SOUNDS`). Die Schläge sind leise und kurz.

| Theme | Schlag | Drone | Zupfton auf der Quinte |
| ----- | ------ | ----- | ---------------------- |
| Techno | trockener 909-Rimshot-Klick | Sägezahn-Pad, resonanter Filter, schnellerer LFO | Acid-Pluck (Sägezahn, resonanter Tiefpass schließt sich) |
| Metal | straffe Snare | verzerrter Powerchord (Waveshaper) | palm-gemuteter, verzerrter Gitarren-Anschlag |
| Dark Pop | weicher Clap (drei kurze Rauschstöße) mit etwas Raum | dunkles, breit verstimmtes Pad | gläserne Glocke |
| Jazz | Besen (Rauschen, das einschwingt) | warmer Rhodes-artiger Akkord | Vibraphon mit Tremolo |
| Psychedelic | Tabla/Tom (der bisherige Standard) | Tanpura-artiger Drone (der bisherige) | Sitar (die bisherige) |
| Synthwave | Gated-Snare mit Raum | breites 80er-Poly-Synth-Pad | Synth-Pluck mit Echo |
| Reggae | Rimshot | Orgel | Dub-Pluck mit langem Delay |
| Punk | rotzige, kurze Snare | angezerrte Gitarre | angezerrter Bass |
| Chiptune | 8-Bit-Square-Blip mit Rausch-Tick | bitcrushed Pulse-Waves | Square-Arpeggio (E, H, E) |

- Der Drone bleibt ein offener A-Akkord mit denselben Stufen und Einsätzen (`src/core/combo.ts`). Pro Theme ändern sich Wellenform und Pegel der Stimmen, Verstimmung, Filter, LFO und optional Verzerrung bzw. Bitcrusher.
- Ein Theme-Wechsel während eines laufenden Drones ändert dessen Klang nicht. Der nächste Drone startet im neuen Theme. Die Schläge wechseln sofort.
- Die Klänge eines Themes werden beim ersten Gebrauch einmal gerendert.

### Theme-Wechsel

- Beim Wechsel im Header spielt der neue Schlag-Sound einmal (Akzent), damit man ihn hört. Der Drone spielt dabei nicht.
- Theme Indie entfällt. Ein gespeichertes Indie wird zu Dark Pop (`LEGACY_THEMES` in `src/ui/theme.ts`).

### Settings

- Die Sound-Auswahl neben den Tasten und in „Test & assign pads“ (Spalte, „Learn pads“, „Set all pads“) ist weg.
- Settings haben jetzt `formatVersion: 2`. Beim Laden wird das alte Feld `sounds` verworfen, alles andere bleibt.
- Neuer Abschnitt „Reset“ mit „Reset settings“: setzt nach Bestätigung alle Einstellungen auf die Standardwerte (auch Lautstärken, Tasten, MIDI- und Navigations-Pads) und speichert sofort. Highscores, eigene Patterns und Songs bleiben.

### Nicht enthalten

- Preview-Sound der Soll-Hits (FR-01) bleibt unverändert.
