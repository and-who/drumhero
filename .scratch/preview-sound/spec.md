# Spec: Preview-Sound für Soll-Hits

Status: done

Quelle: FR-01 in `FEATURE-REQUESTS.md`.

## Lösung

- Neuer Lautstärkekanal `volumes.preview` in den Volume-Controls („Preview“), neben Master, Song, Hits und Click.
- Jede Note des Patterns spielt zu ihrem Soll-Zeitpunkt einen Preview-Sound. Die Session plant ihn ein, sobald die Note erzeugt wird (`IAudioEngine.schedulePreview`). Pause und Sprung verwerfen geplante Previews (`cancelScheduled`).
- Vorschläge (Flam/Drag) bekommen keinen eigenen Preview-Sound.

## Entscheidungen zu den offenen Fragen

- **Eigener Klang:** Ja. Ein kurzer Woodblock-artiger „Tok“, deutlich anders als Hit-Sounds und Click. Er ist je Hand gepannt (L −0,5, R +0,5), Akzente sind lauter.
- **Standard 0:** Ja. Der Regler steht anfangs auf 0, damit bestehende Spieler nicht plötzlich einen zweiten Sound zu ihren Schlägen hören.

## Migration

Keine. `volumes.preview` kommt per `deepMerge` aus `DEFAULT_SETTINGS`.
