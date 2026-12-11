# DrumHero – Idee

## Kurzbeschreibung

DrumHero ist ein Übungsspiel für Schlagzeuger im Stil von Guitar Hero: Noten laufen über den Bildschirm auf eine Trefferlinie zu, und der Spieler schlägt sie im richtigen Moment. Anders als bei Guitar Hero geht es nicht um Songs, sondern um **Drum-Rudiments** – die Grundtechniken wie Single Stroke Roll, Paradiddle oder Flam.

Ziel: Rudiments spielerisch, messbar und motivierend üben.

## Plattform

**Web** – läuft im Browser, ohne Installation.

## Vorgehen: Prototyp mit Fokus auf Architektur

Der erste Entwurf ist ein **Prototyp**. Er soll den Kern beweisen – latenzarme Eingabe, zeitgenaues Metronom, Bewertung der Schläge – und noch kein fertiges Produkt sein.

Der Schwerpunkt liegt auf einer **erweiterbaren Architektur**, damit spätere Themen ohne Umbau des Kerns ergänzt werden können:

- **Oberfläche und Animationen** sind austauschbar: Die Spiellogik (Timing, Bewertung, Pattern-Ablauf) kennt die Darstellung nicht. Die Oberfläche ist nur eine Schicht, die den Zustand anzeigt, und kann später neu gestaltet werden.
- **Eingabearten** stecken hinter einer gemeinsamen Schnittstelle (Schlag mit Hand und Zeitstempel). Tastatur, MIDI und Mikrofon sind einzelne Adapter; neue Quellen lassen sich ergänzen.
- **Features** wie Level, Statistik, Pattern-Editor oder MP3-Analyse bauen auf einem klaren Kern auf (Pattern-Modell, Zeitbasis, Bewertung) und werden als eigene Module ergänzt.
- **Datenformate** (Patterns, Level, Statistik, Export) sind versioniert und unabhängig von der Oberfläche.

Im Prototyp darf die Oberfläche schlicht sein. Optik, Animationen und der genaue Funktionsumfang werden später ausgebaut.

### Technik des Prototyps: einfach starten und los

Der Prototyp ist eine **Single-Page-Application mit schlankem, gängigem Setup**:

- Ein Framework ist erlaubt (z. B. React), solange das Setup einfach bleibt – keine komplexe Toolchain, kein Backend
- Vorschlag: **Vite + React + TypeScript** – ein Standard-Setup mit wenigen Abhängigkeiten und schnellem Dev-Server
- Für Audio, MIDI, Mikrofon und Speicher werden die Browser-APIs direkt genutzt (Web Audio, Web MIDI, `getUserMedia`, IndexedDB), ohne zusätzliche Bibliotheken
- Weitere Abhängigkeiten nur, wenn sie klar Arbeit sparen

Starten:

```sh
npm install
npm run dev
```

und dann die angezeigte `http://localhost:…`-Adresse im Browser öffnen. `localhost` gilt als sicherer Kontext, daher funktionieren Mikrofon, `AudioWorklet` und Web MIDI dort.

**Wichtig für die Latenz:** Der zeitkritische Kern (Zeitbasis, Eingabe, Bewertung) ist reines TypeScript und läuft unabhängig vom Framework. React ist nur die Oberflächen-Schicht für Menüs, Editor und Statistik. Die Spielansicht mit den laufenden Noten zeichnet direkt per `requestAnimationFrame` (z. B. auf ein Canvas), nicht über React-Re-Renders.

## Zielgruppe

- Schlagzeug-Einsteiger, die die Rudiments lernen wollen
- Fortgeschrittene, die Tempo, Timing und Gleichmäßigkeit verbessern wollen

## Kernidee

- Jedes Rudiment wird als Pattern dargestellt, mit **Sticking** (R = rechts, L = links) und Akzenten.
- Zwei Spuren – linke Hand und rechte Hand – laufen auf eine Trefferlinie zu.
- Der Spieler schlägt im Takt; das Spiel bewertet jeden Schlag (z. B. Perfect / Good / Miss).
- Tempo (BPM) ist einstellbar und kann schrittweise gesteigert werden.

## Leitprinzip: Latenzfreiheit

Geringstmögliche Latenz hat oberste Priorität – bei allen Eingabearten. Bei einem Timing-Trainer verfälscht jede Millisekunde Verzögerung die Bewertung und das Spielgefühl.

Leitlinien:

- **Exakte Zeitstempel:** Jeder Schlag wird mit dem genauesten verfügbaren Zeitstempel erfasst (z. B. `event.timeStamp` bei Tastatur, Zeitstempel der MIDI-Nachricht), nicht mit dem Zeitpunkt der Verarbeitung.
- **Eine gemeinsame Zeitbasis:** Metronom, Noten und Eingaben beziehen sich auf dieselbe Uhr (Web Audio `AudioContext`-Zeit), damit Audio, Anzeige und Bewertung synchron sind.
- **Audio vorausplanen:** Click und Sounds werden über die Web Audio API im Voraus zeitgenau geplant, nicht per `setTimeout`.
- **Rendering von der Logik trennen:** Die Bewertung hängt nicht von der Framerate ab; die Darstellung läuft per `requestAnimationFrame`.
- **Latenz-Kalibrierung:** Ein Kalibrierungsmodus misst die Latenz von Ausgabe und Eingabe (z. B. „im Takt zum Click tippen“) und gleicht sie aus.
- **Latenz messbar machen:** Ein Debug-/Statistikmodus zeigt die gemessenen Latenzen und Timing-Abweichungen an.

## Eingabe

Alle Eingabearten werden auf geringe Latenz optimiert:

- **Tastatur** (z. B. zwei Tasten für links/rechts) – der einfachste Einstieg
- **MIDI** über die Web MIDI API (E-Drum oder Practice Pad mit Trigger)
- **Mikrofon** über die Web Audio API (`getUserMedia` mit deaktivierter Echo-Unterdrückung, Rauschunterdrückung und Lautstärkeregelung) und Onset-Erkennung in einem `AudioWorklet` – für das Üben am echten Practice Pad

## Eigene Patterns

Neben den vorgegebenen Rudiments können Spieler eigene Patterns anlegen und üben:

- Pattern-Editor: Sticking (R/L), Akzente, Notenwerte bzw. Unterteilung, Taktart
- Speichern und erneutes Öffnen eigener Patterns
- Eigene Patterns werden genau wie die eingebauten Rudiments geübt und bewertet
- Später denkbar: Patterns teilen (Export/Import, Link)

## Gamification & Statistik

Für jedes Pattern und jedes Level bekommt der Spieler seine Statistik und Bewertung angezeigt:

- **Level:** Zusammenstellungen aus mehreren Patterns bzw. Rudiments, z. B. mit steigendem Tempo oder steigender Schwierigkeit
- **Bewertung pro Durchgang:** Punkte, Trefferquote, Verteilung Perfect / Good / Miss, z. B. als Gesamtnote oder Sterne
- **Timing-Statistik:** durchschnittliche Abweichung in ms, Tendenz (eher zu früh oder zu spät), Gleichmäßigkeit, getrennt nach linker und rechter Hand
- **Verlauf:** Entwicklung über die Zeit, Bestwerte und höchstes sauber gespieltes Tempo pro Pattern

## Datenhaltung

- **Kein Server, kein Account:** Alle Daten (Statistiken, eigene Patterns, Level, Einstellungen wie die Latenz-Kalibrierung) bleiben lokal im Browser – in Local Storage oder IndexedDB.
- **Export/Import:** Alle Daten lassen sich als Datei (z. B. JSON) exportieren und wieder importieren, etwa beim Wechsel des Browsers oder Geräts oder als Backup.
- Die Exportdatei trägt eine Formatversion, damit ältere Exporte auch mit späteren Versionen der App importierbar bleiben.

## Optional: Level aus MP3 erzeugen

Optionales Feature, nicht Teil der ersten Version.

- Der Spieler lädt eine MP3 hoch.
- Die App analysiert die Schlagzeugspur: Sie erkennt die Anschläge (Onsets) und das Tempo und erzeugt daraus ein eigenes Level.
- Beim Spielen läuft die MP3 mit, und der Spieler versucht, dem Schlagzeug zu folgen – wie bei Guitar Hero mit einem echten Song.
- Die Analyse läuft komplett im Browser; die MP3 verlässt das Gerät nicht.
- Auch hier gilt das Latenz-Prinzip: Die Musik wird über die Web Audio API abgespielt und läuft auf derselben Uhr wie die Bewertung.

Herausforderungen:

- Schlagzeug-Anschläge in einem fertig abgemischten Song zuverlässig erkennen (andere Instrumente stören)
- Die erkannten Schläge den Spuren zuordnen: Hände (L/R) lassen sich aus Audio nicht ablesen und müssen sinnvoll verteilt werden
- Einfache Nachbearbeitung im Pattern-Editor, um Erkennungsfehler zu korrigieren

## Features (erste Sammlung)

- Auswahl von Rudiments (Start mit den wichtigsten, z. B. aus den 40 PAS-Rudiments)
- Eigene Patterns anlegen und üben
- Level aus mehreren Patterns zusammenstellen
- Metronom / Click
- Timing-Auswertung pro Schlag (zu früh / zu spät / passend, in ms)
- Latenz-Kalibrierung
- Übungsmodus: Tempo langsam steigern
- Statistik und Bewertung pro Pattern und Level
- Export/Import aller Daten
- Optional: Level aus einer hochgeladenen MP3 erzeugen

## Prototyp-Spezifikation

Ergebnis der Klärungsrunden. Diese Entscheidungen gelten für den Prototyp.

### Umfang

- **Eingabe:** Tastatur und MIDI. Mikrofon folgt nach dem Prototyp; die Adapter-Schnittstelle ist dafür bereits ausgelegt.
  - Tastatur: F = links, J = rechts, in den Einstellungen änderbar.
  - MIDI: Lern-Modus („Schlage jetzt das linke Pad“ / „… das rechte Pad“). Kommen alle Schläge von nur einer Note, schaltet die App auf den Bewertungsmodus „nur Timing“.
- **Spuren:** zwei Hand-Spuren (L/R). Das Pattern-Format hat ein optionales Feld `instrument` für spätere Erweiterungen.
- **Rudiments:** Single Stroke Roll, Double Stroke Roll, Single Paradiddle, Single Stroke Four (Triole).
- **Pattern-Modell:** Akzente, beliebige Unterteilungen inkl. Triolen, Diddles (zwei Schläge derselben Hand), Vorschläge (Flam/Drag). Vorschläge sind modelliert, werden aber noch nicht bewertet.
- **Ansichten:**
  1. Start: Rudiment, BPM, Modus (fest/endlos)
  2. Spiel: Einzähler, fallende Noten
  3. Ergebnis
  4. Einstellungen: Tasten, MIDI-Lernmodus, Lautstärken, Toleranzen, Vorlaufzeit
  5. Kalibrierung

  Gewechselt wird über einen Zustand in React, ohne Router-Bibliothek.
- **Nicht im Prototyp:** Pattern-Editor, Level, Statistik-Ansichten, Export/Import, MP3-Feature. Das Datenmodell ist aber bereits darauf ausgelegt.

### Ablauf einer Übung

- **Fester Durchgang:** 1 Takt Einzähler, dann 8 Takte, dann der Ergebnis-Bildschirm. Ab 90 % Trefferquote (Stufe A) schlägt die App +5 BPM für den nächsten Durchgang vor.
- **Endlosschleife:** Das Pattern wiederholt sich, bis man stoppt. Optional steigt das Tempo automatisch um +N BPM alle X Takte. Beim Stoppen wird der Durchgang gespeichert und als Modus „endlos“ markiert; Bestwerte werden nur aus vergleichbaren Durchgängen berechnet.
- Schwelle, Schrittweite und Intervall der Tempo-Steigerung sind einstellbar.
- **Abbruch:**
  - Esc bricht einen festen Durchgang ab; er wird nicht gespeichert.
  - Ein Tab-Wechsel bricht ebenfalls ab, weil Timing und Audio im Hintergrund unzuverlässig sind.
  - Endlos-Durchgänge werden in beiden Fällen gespeichert.

### Bewertung

- **Zeitfenster** (alle konfigurierbar):
  - ±25 ms: Perfect
  - ±50 ms: Good
  - ±50 bis ±100 ms: Miss (zu früh/zu spät); die Abweichung fließt in die Timing-Statistik
  - jenseits ±100 ms: Der Schlag wird ignoriert.
- Alle Fenster werden auf die halbe Distanz zur Nachbarnote begrenzt, damit sie sich nicht überlappen.
- Kommt bis zum Ende ihres Fensters kein Schlag, ist die Note ein Miss.
- **Falsche Hand** zählt als Fehler, wenn die Eingabe die Hand kennt; sonst wird nur das Timing bewertet.
- **Akzente** werden nur angezeigt, nicht bewertet. Die Velocity wird pro Schlag gespeichert.
- **Trefferquote:** gewichtet, Perfect = 100, Good = 70, Miss bzw. falsche Hand = 0.
- **Stufen:** S ≥ 95 %, A ≥ 90 %, B ≥ 80 %, C darunter. Kein Combo-Multiplikator.
- **Ergebnis-Bildschirm:**
  - Trefferquote und Stufe
  - Verteilung Perfect/Good/Miss/falsche Hand
  - durchschnittliche Abweichung in ms getrennt nach L/R (früh/spät)
  - gegebenenfalls der Tempovorschlag
  - Buttons „Nochmal“ und „Zurück“

### Audio und Latenz

- Eine gemeinsame Zeitbasis über die Web-Audio-Uhr.
- **Metronom:** Viertel mit betonter Eins; die Unterteilung kann optional mitgeclickt werden. Der Click wird über die Web Audio API im Voraus geplant.
- **Schlag-Sound:** standardmäßig an bei Tastatur, aus bei MIDI. Er wird direkt beim Event abgespielt, ohne Umweg über React.
- Getrennte Lautstärkeregler für Click und Schlag-Sound.
- **Kalibrierung:** Der Spieler schlägt zum Click mit; der durchschnittliche Versatz wird als Offset gespeichert, getrennt für Tastatur und MIDI. Ein visueller Kalibrierungstest folgt später.
- **Spielansicht:** vertikal mit zwei Spuren, R/L in den Noten, Akzente größer bzw. heller. Sie zeichnet auf ein Canvas per `requestAnimationFrame`. Die Vorlaufzeit ist fest (Standard 2 s, einstellbar); bei höherem BPM rücken die Noten enger zusammen.

### Technik

- Vite + React + TypeScript, direkt im Ordner `drumhero/`, als Git-Repository.
- Der zeitkritische Kern (Zeitbasis, Pattern-Zeitberechnung, Zuordnung Schlag → Note, Bewertung) ist reines TypeScript ohne React- und Browser-Abhängigkeit und wird mit Vitest getestet. Die Oberfläche bleibt im Prototyp ungetestet.
- **IndexedDB** speichert pro Durchgang:
  - die Rohdaten: jeder Schlag mit Zeitstempel, Hand, Velocity und Zuordnung zur Note
  - eine Zusammenfassung
  - außerdem Einstellungen und Kalibrierung
- Code und Oberfläche auf Englisch.
- Hauptziel sind Chromium-Browser; Safari nur „best effort“, ohne MIDI.

## Offene Fragen

- Welches konkrete JSON-Format nutzen wir für Patterns? Das wird beim Bau des Prototyps festgelegt.
- Was passiert beim Import, wenn schon Daten vorhanden sind: zusammenführen oder ersetzen?
- Weitere Gamification-Elemente: Streaks, Übungsziele, Freischalten von Leveln?
- MP3-Feature: Werden auch erzeugte Level und Song-Daten exportiert? Die MP3 selbst gehört wegen der Dateigröße und aus Urheberrechtsgründen eher nicht in den Export.
