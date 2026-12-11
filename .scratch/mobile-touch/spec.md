# Spec: Mobile- und Touch-Optimierung

Status: done

Quelle: FR-13 in `FEATURE-REQUESTS.md`.

## Lösung

- **Touch-Eingabe:** Neuer `TouchAdapter` (`src/platform/touch.ts`) mit eigenem `InputKind` `'touch'`. Er hört auf `pointerdown` (Capture-Phase) und wertet nur Elemente mit `data-touch-hand="L|R"` aus. Jeder Finger löst ein eigenes `pointerdown` aus, also gehen auch beide Hände gleichzeitig. Zeitstempel ist `event.timeStamp`, wie bei der Tastatur. Judge und Session bleiben unverändert.
- **Touch-Flächen im Spiel:** Zwei Flächen über den unteren 45 % des Spiel-Screens, links L, rechts R. Sie sind nur bei `(hover: none) and (pointer: coarse)` sichtbar, also nur auf Touch-Geräten. Die Darstellung ist dezent: ein leichter Verlauf in der Handfarbe, eine dünne Trennlinie und ein kleines „L“ oder „R“ in der Ecke. Beim Tippen leuchten sie kurz auf. `touch-action: none` verhindert Scrollen und Zoomen, langes Drücken öffnet kein Kontextmenü. Der Renderer bleibt unverändert.
- **Kalibrierung:** Touch nutzt den Tastatur-Kalibrierwert. Die Kalibrierung nimmt bei „Keyboard or touch“ auch Taps an. In den Einstellungen heißt das Feld jetzt „Keyboard / touch offset“.
- **Start-Screen:** Unter „Input“ steht auf Touch-Geräten „Touch“ statt „Keyboard“.
- **Layout auf kleinen Bildschirmen:**
  - Bis 600 px Breite oder 500 px Höhe ist der Header nicht mehr sticky, er scrollt mit. Sonst nähme er im Hochformat ein Viertel und im Querformat die Hälfte des Bildschirms ein.
  - Bis 600 px: kompaktere Navigation (alle drei Punkte passen), Lautstärkeregler als 5-spaltiges Raster über die volle Breite, weniger Innenabstand bei Panels und Settings-Abschnitten.
  - Settings-Raster: Spalten mindestens `min(340px, 100%)`, damit die Abschnitte auf dem Handy nicht rechts überstehen.
  - Im Spiel entfallen auf Touch-Geräten der Tastatur-Hinweis („Esc to abort“) und die Debug-Zeile. Bis 600 px Breite werden auch die Lautstärkeregler im Spiel ausgeblendet, weil sie die BPM-Anzeige überdecken. Im Header sind sie vor dem Lauf verfügbar.

## Nicht umgesetzt

- Querformat wird weder empfohlen noch erzwungen. Das Spiel ist in beiden Formaten spielbar.
- Kein eigener Kalibrierwert für Touch.
