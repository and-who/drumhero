# Spec: Eigene Sounds pro Pad

Status: done (abgelöst durch FR-12, `.scratch/theme-sounds/spec.md`)

Quelle: FR-03 in `FEATURE-REQUESTS.md`.

## Lösung

- Feste Auswahl synthetischer Klänge (`HitSound`): Snare 1 (der bisherige Klang), Snare 2, Snare 3, Tom, Bass, Hi-Hat. Die Rezepte stehen in `HIT_SPECS` in `src/platform/audio.ts`.
- Neues Settings-Feld `sounds`: `keyboardLeft`, `keyboardRight`, `mic` und `pads: Array<{ note, sound }>`. Die Logik (Auflösen, Setzen, Bereinigen) liegt in `src/core/hitSounds.ts`.
- Die Tastatur-Sounds wählt man in den Settings neben der Taste. Die Pad-Sounds wählt man unter „Test & assign pads“ in der neuen Spalte „Sound“. Beim Testen spielt jedes Pad seinen Sound.
- Eine Auswahl spielt den Sound sofort einmal an.
- Standard: Ohne Zuordnung klingt alles wie Snare 1. `pads` enthält nur Abweichungen vom Standard.

## Offen

- Das Mikrofon hat ein Sound-Feld (`sounds.mic`), aber noch keine Bedienung: Es gibt noch keinen Mikrofon-Input-Adapter.

## Migration

Keine. `loadSettings` bereinigt `sounds` mit `normalizeSounds`: Unbekannte Sounds werden zum Standard, ungültige Pad-Einträge fallen weg.
