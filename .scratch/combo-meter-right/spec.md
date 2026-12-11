# Spec: Combo-Meter rechts und größer

Status: done

Quelle: FR-07 in `FEATURE-REQUESTS.md`. Baut auf FR-05 (`.scratch/combo-mode/spec.md`) auf.

## Lösung

- Der Combo-Meter ist jetzt ein senkrechter Balken am rechten Bildschirmrand (28 px Abstand), 40 px breit (vorher 220 × 8 px waagerecht unter den Lanes).
- Er endet unten auf Höhe der Hit-Line und ist bis zu 420 px hoch. Oben hält er mindestens 200 px Abstand, damit er nicht unter die Lautstärkeregler rechts oben rutscht. Ist dafür kein Platz (unter 80 px), wird er nicht gezeichnet.
- Er füllt sich von unten. „COMBO“ steht darunter, die Zahl der Perfects in Folge groß darüber („IN A ROW“).
