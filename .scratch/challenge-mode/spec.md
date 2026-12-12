# Spec: Challenge-Modus und Ankündigung von Wechseln

Status: done

Quelle: FR-14, FR-15 und FR-17 in `FEATURE-REQUESTS.md`.

## Challenge (FR-14)

- **Start:** Auf dem Start-Screen gibt es neben „Start“ einen gleich großen und gleich gestalteten Button „Challenge“, für Rudiments, eigene Patterns und Songs. Der Modus-Schalter „Fixed / Endless“ gilt nur für „Start“. Die Challenge läuft endlos, bis man stoppt (Esc / Back), und wird dann gespeichert wie ein Endlos-Lauf.
- **Stoppen:** Während einer Challenge steht in der Leiste oben neben „Pause“ der Button „■ Stop challenge“. Er macht dasselbe wie Esc: Lauf beenden, speichern, Ergebnis zeigen. In der Challenge ist er der hervorgehobene Button, „Pause“ ist dann normal gestaltet. In anderen Modi gibt es ihn nicht (FR-17).
- **Stufen:** Ein Rudiment oder Pattern hat eine Stufe. Ein Song hat eine Stufe pro Part, in Song-Reihenfolge; Wiederholungen eines Parts zählen nicht, eine Stufe läuft in Schleife, bis sie wechselt (`challengeStages`).
- **Level:** (Stufe, BPM). Gestartet wird mit Stufe 1 und dem eingestellten Tempo.
- **Aufstieg:** Liegt die Accuracy der letzten `holdBars` gespielten Takte im Schnitt bei mindestens `upAccuracy`, geht es zur nächsten Stufe. Nach der letzten Stufe geht es mit der ersten Stufe und +`stepBpm` weiter; bei nur einer Stufe steigt direkt das Tempo.
- **Kein Abstieg:** Hält man die Accuracy nicht, bleibt man auf Stufe und Tempo, bis man sie hält. Man fällt nie zurück.
- **Grenzen:** Tempo höchstens 300 BPM (wie auf dem Start-Screen). Oben wird nichts mehr angekündigt.
- **Bewertet** werden nur Takte, die seit dem letzten Wechsel auf dem aktuellen Level gespielt wurden. Takte ohne Noten zählen nicht. Ist ein Wechsel angekündigt, wird bis zum Wechsel nicht weiter bewertet. Ein durch Pause oder Sprung unterbrochener Takt zählt nicht.
- **Zeitpunkt:** Ein Wechsel wird frühestens `ANNOUNCE_BARS` (2) Takte nach der Entscheidung wirksam, immer auf einer Taktgrenze und am Ende eines Pattern-Durchlaufs (ein Pattern über 2 Takte wird zu Ende gespielt). Wechselt die Stufe, kommt davor ein Solo-Takt (FR-26, siehe `.scratch/solo-part/spec.md`).
- **Einstellungen** (Settings → Challenge, Defaults): Aufstieg ab 90 %, über 4 Takte, Schrittweite 5 BPM.
- **Ergebnis:** Modus „Challenge“ (`RunMode = 'challenge'`). Der Lauf speichert zusätzlich das höchste erreichte Tempo und die Stufe dazu (`RunRecord.challenge`, optional, auch im `ScoreEntry`). Das Ergebnis zeigt „Highest level: 125 BPM · stage 2/3“ und „New challenge highscore“, wenn der Lauf den bisherigen übertrifft.
- **Challenge-Highscore** (`challengeHighscore`, seit FR-18 nur geschaffte Level, siehe `.scratch/challenge-highscore/spec.md`): pro Pattern bzw. Song der Challenge-Lauf mit dem höchsten Tempo, bei Gleichstand die spätere Stufe, dann der frühere Lauf. Angezeigt in der Detailansicht und im Ergebnis neben dem Accuracy-Highscore („Challenge highscore ▲ 125 BPM“) und in der Library als „▲125“ vor der besten Stufe.

## Ankündigung (FR-15)

- Angekündigt wird jeder Wechsel von Pattern oder Tempo: Part-Wechsel in Songs (nicht Wiederholungen, nicht derselbe Part noch einmal), Tempo-Schritte der Endlos-Rampe und jeder Aufstieg in der Challenge. Der Start des Laufs ist kein Wechsel.
- **Logik:** `Sequencer.changes(from, to)` liefert die Wechsel (Zeit, neuer Pattern-Name oder null, BPM vorher und nachher).
- **Anzeige** (`renderer.ts`, `drawAnnouncement`): Text mittig über den Lanes, z. B. „Next: Paradiddle“, „120 → 125 BPM“, in der Challenge mit „Level up“ davor.
  - Beginnt 2 Takte vor dem Wechsel (höchstens ab dem vorigen Wechsel), klein und transparent.
  - Wird bis zum Wechsel größer und deckender und blinkt im Takt: erst in Vierteln, dann in Achteln, im letzten Beat in Sechzehnteln. Jeder Puls endet auf einem Schlag, der letzte genau auf dem Wechsel.
  - Nach dem Wechsel blendet er kurz aus.

## Grenzen

- Die Minimap zeigt in der Challenge nur die schon geplanten Takte, weil die Zukunft von der Accuracy abhängt.
- Sprung zurück in der Minimap spielt die geplanten Takte noch einmal; die Challenge bewertet dabei einfach weiter die gespielten Takte.
