# DrumHero

Übungsspiel für Drum-Rudiments im Browser, im Stil von Guitar Hero: Noten laufen auf eine Trefferlinie zu, jeder Schlag wird auf die Millisekunde bewertet. Aktuell ein Prototyp – Hintergrund und Spezifikation stehen in [idea.md](idea.md).

## Starten

Voraussetzung: Node.js 20 oder neuer.

```sh
npm install
npm run dev
```

Dann die angezeigte `http://localhost:…`-Adresse in Chrome oder Edge öffnen. Safari funktioniert eingeschränkt und ohne MIDI.

## Spielen

- **Tastatur:** `F` = linke Hand, `J` = rechte Hand (in den Einstellungen änderbar), `Esc` bricht ab.
- **MIDI:** In den Einstellungen per Lernmodus linkes und rechtes Pad zuweisen. Pad-Sounds lassen sich pro Pad wählen, per „Learn pads“ anschlagen oder mit „Set all pads“ für alle Pads setzen.
- Vor dem ersten Spielen einmal **Calibration** durchlaufen, damit die Eingabelatenz ausgeglichen wird.

## Weitere Befehle

| Befehl              | Zweck                         |
| ------------------- | ----------------------------- |
| `npm test`          | Tests des Timing-Kerns (Vitest) |
| `npm run typecheck` | TypeScript prüfen             |
| `npm run build`     | Produktions-Build nach `dist/` |

## Aufbau

- `src/core/` – Spiellogik ohne Browser-Abhängigkeit: Pattern-Modell, Zeitberechnung, Bewertung, Rudiments
- `src/platform/` – Browser-APIs: Web Audio, Tastatur, Web MIDI, IndexedDB
- `src/ui/` – React-Ansichten, Spielsitzung und Canvas-Darstellung

Die Schnittstellen zwischen den Schichten stehen in [src/core/contracts.ts](src/core/contracts.ts).

## Lizenz

[PolyForm Noncommercial 1.0.0](LICENSE.md) – Nutzung, Änderung und Weitergabe sind für nicht-kommerzielle Zwecke frei erlaubt (privat, Hobby, Lernen, Schulen, gemeinnützige Organisationen). Für kommerzielle Nutzung bitte vorher Kontakt aufnehmen.
