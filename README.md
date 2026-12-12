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
- **MIDI:** In den Einstellungen per Lernmodus linkes und rechtes Pad zuweisen. Der Schlag-Sound kommt vom Theme (oben rechts), jedes Theme klingt anders. Jeder Schlag ist leicht zufällig verstimmt, damit schnelle Wirbel nicht mechanisch klingen.
- **Touch:** Auf Smartphone und Tablet erscheinen im Spiel zwei Tippflächen im unteren Bildschirmbereich, links für die linke, rechts für die rechte Hand. Querformat ist bequemer.
- **Library:** Die Rudiments sind in vier aufklappbare Tiers gruppiert, nach der Lernreihenfolge von Dr. John Wooton ([Vic Firth: 40 Essential Rudiments](https://ae.vicfirth.com/education/40-essential-rudiments/)); Tier 1 enthält zusätzlich die Notenwerte als Einstieg. Am Tier steht, wie viele Patterns schon gespielt wurden, und der Durchschnitt ihrer Highscores (Ø, eingefärbt wie die Tiers).
- **Anhören:** In der Detailansicht von Rudiments, Patterns und Songs sowie im Pattern-Editor und Song-Builder spielt **Play** das Pattern in Schleife vor (Theme-Sound, links/rechts nach Hand, mit Click), **Pause** hält an, und Play macht dort weiter. Es läuft im eingestellten Tempo; Tempo- und Pattern-Änderungen übernimmt es sofort. Der gerade klingende Schlag (bzw. bei Songs der Part) ist markiert.
- Vor dem ersten Spielen einmal die Kalibrierung durchlaufen (**Settings → Calibration → Measure latency**, danach speichern), damit die Eingabelatenz ausgeglichen wird.
- **Challenge:** Der Button neben „Start“ startet eine Endlosschleife, die mitwächst. Hält man die Accuracy (Standard: ab 90 % über 4 Takte), kommt bei Songs der nächste Part, nach dem letzten Part (oder bei einem einzelnen Pattern direkt) steigt das Tempo um 5 BPM. Hält man sie nicht, bleibt man auf dem Level. Das höchste geschaffte Tempo ist der Challenge-Highscore (in der Library als „▲125“, eingefärbt wie die Tiers: ab 130 BPM S, ab 110 A, ab 90 B, darunter C). Geschafft ist ein Level erst, wenn man dort die Accuracy gehalten hat; bei Songs zählt ein geschafftes Pattern auch für dessen eigenen Challenge-Highscore. Schlägt man einen Highscore, erscheint „New highscore“ auf dem Screen. Mit Combo-Modus werden Click und Preview leiser, je voller die Combo-Leiste ist, und sind bei voller Leiste ganz stumm – das Timing muss man dann selbst halten. Schwelle, Dauer und Schrittweite stehen in den Einstellungen.
- **Songs:** Im Song-Builder lassen sich Rudiments und eigene Patterns aneinanderreihen. Ein **Solo** ist ein Takt, in dem man frei spielt und nichts gewertet wird – ein Übergang zum nächsten Part. Wie jeder Part lässt es sich mehrmals hintereinander spielen. In der Challenge werden die Solos des Songs ignoriert; stattdessen kommt vor jedem Pattern-Wechsel ein Solo-Takt. Die Timeline links zeigt, wo welcher Part beginnt.
- **Combo:** Die Combo-Anzeige zeigt immer, wie viele Perfect-Schläge man gerade in Folge gespielt hat („in a row“), und darüber den längsten Wert des aktuellen Runs („Max“). Je länger die Serie, desto größer und heller leuchten „Combo“ und die Zahl; jeder Perfect-Schlag lässt die Zahl kurz aufpoppen, bei langen Serien zittert sie leicht. Ab mehr als 10 Perfect-Schlägen in Folge bekommen auch die herabfallenden Noten Effekte: einen leuchtenden Schweif, stärkeres Glühen im Takt und einen gelegentlichen Glanz; bei langen Serien sprühen Funken im Schweif. Reißt die Serie ab, klingen die Effekte wieder aus. Die Max-Combo jedes Runs wird gespeichert: Sie steht im Ergebnis, und die längste Combo eines Patterns erscheint in der Detailansicht neben dem Highscore. Schlägt man sie, erscheint „New max combo“.
- Ein Schlag mit der falschen Hand zählt als Miss.
- Jeder Wechsel von Pattern oder Tempo wird zwei Takte vorher angekündigt: Der Text über den Lanes wird bis zum Wechsel größer und blinkt im Takt immer schneller.

## Weitere Befehle

| Befehl              | Zweck                         |
| ------------------- | ----------------------------- |
| `npm test`          | Tests des Timing-Kerns (Vitest) |
| `npm run typecheck` | TypeScript prüfen             |
| `npm run build`     | Produktions-Build nach `dist/` |

## Aufbau

- `src/core/` – Spiellogik ohne Browser-Abhängigkeit: Pattern-Modell, Zeitberechnung, Bewertung, Rudiments
- `src/platform/` – Browser-APIs: Web Audio, Tastatur, Touch, Web MIDI, IndexedDB
- `src/ui/` – React-Ansichten, Spielsitzung und Canvas-Darstellung

Die Schnittstellen zwischen den Schichten stehen in [src/core/contracts.ts](src/core/contracts.ts).

## Lizenz

[PolyForm Noncommercial 1.0.0](LICENSE.md) – Nutzung, Änderung und Weitergabe sind für nicht-kommerzielle Zwecke frei erlaubt (privat, Hobby, Lernen, Schulen, gemeinnützige Organisationen). Für kommerzielle Nutzung bitte vorher Kontakt aufnehmen.
