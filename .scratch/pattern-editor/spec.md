# Spec: Pattern-Editor

Status: ready-for-agent

Quelle: `idea.md`, Abschnitt „Eigene Patterns“. Dort war der Pattern-Editor ausdrücklich nicht Teil des Prototyps. Das Datenmodell ist aber schon darauf ausgelegt.

## Problem Statement

Spieler können im Moment nur die vier eingebauten Rudiments üben: Single Stroke Roll, Double Stroke Roll, Single Paradiddle und Single Stroke Four. Wer ein anderes Rudiment, eine Variante (z. B. mit verschobenen Akzenten) oder eine eigene Übung trainieren will, kann das nicht. Patterns lassen sich nur im Code anlegen. Damit fehlt der App ein Grund, sie über die ersten Übungen hinaus weiter zu benutzen.

## Solution

In einem Pattern-Editor legt der Spieler eigene Patterns an, bearbeitet sie und löscht sie wieder. Die Eingabe läuft über ein Raster:

- Der Spieler wählt Taktart, Unterteilung und Anzahl der Takte.
- Für jede Rasterzelle legt er fest, ob dort ein Schlag liegt und mit welcher Hand (R/L). Außerdem kann er die Zelle akzentuieren und ihr einen Vorschlag (Flam/Drag) geben.

Eigene Patterns werden lokal im Browser gespeichert. In der Startansicht stehen sie neben den eingebauten Rudiments. Sie werden genau wie diese geübt, bewertet und in Durchgängen gespeichert. Ein eingebautes Rudiment kann als Vorlage dienen: Es wird kopiert und die Kopie bearbeitet.

## User Stories

1. As a player, I want to create a new pattern from the start view, so that I can practice exercises that aren't built in.
2. As a player, I want to give my pattern a name, so that I can find it again in the pattern list.
3. As a player, I want to choose a time signature (e.g. 2/4, 3/4, 4/4, 5/4, 6/8, 7/8), so that I can practice exercises in odd meters too.
4. As a player, I want to choose the subdivision per beat (8ths, 16ths, 32nds, 8th-note triplets, 16th-note triplets), so that the grid matches my sticking.
5. As a player, I want to set the pattern length to 1 to 4 bars, so that longer stickings that don't repeat every bar are possible.
6. As a player, I want to see the pattern as a grid with one column per subdivision step, so that I can tell at a glance where strokes fall.
7. As a player, I want to see beat and bar boundaries in the grid highlighted, so that I keep my bearings in longer patterns.
8. As a player, I want to cycle a cell through empty → R → L → empty with one click, so that I can enter sticking quickly.
9. As a player, I want to fill cells with keys as well (R, L, Delete/Backspace, arrow keys to move), so that I can enter long stickings without a mouse.
10. As a player, I want to accent a stroke, so that I can train accent patterns like the paradiddle.
11. As a player, I want to see accented strokes highlighted in the editor, so that I can spot accent patterns visually.
12. As a player, I want to give a stroke a grace note (flam or drag), so that I can model rudiments like the flam tap.
13. As a player, I want the grace note to be on the opposite hand automatically, so that I don't have to set it separately.
14. As a player, I want to know that grace notes are displayed but not yet judged, so that I'm not surprised by the result.
15. As a player, I want to fill the grid with a sticking string (e.g. "RLRR LRLL"), so that I can transfer well-known rudiments from sheet music quickly.
16. As a player, I want to clear the entire grid, so that I can start over.
17. As a player, I want existing strokes to be kept as far as possible when I change the subdivision, so that a switch doesn't wipe my input.
18. As a player, I want a warning before strokes are lost because of a change to the grid or length, so that I don't delete anything by accident.
19. As a player, I want a pattern with no strokes to be impossible to save, so that I don't end up with empty patterns in the list.
20. As a player, I want to be told what is missing when saving fails (e.g. no name, no stroke), so that I can fix it.
21. As a player, I want to save my pattern, so that it's still there after a reload.
22. As a player, I want to see my own patterns in the start view next to the built-in rudiments, but clearly separated, so that I can tell them apart.
23. As a player, I want to pick my own pattern as the exercise just like a built-in rudiment, so that I can practice it with BPM and mode (fixed/endless).
24. As a player, I want my own patterns to be judged with the same rules (Perfect/Good/Miss/wrong hand, accuracy, tier), so that the results are comparable.
25. As a player, I want runs of my own patterns to be saved, so that their history is preserved.
26. As a player, I want to open and change a saved pattern, so that I can fix mistakes or develop the exercise further.
27. As a player, I want to cancel editing without saving, so that unwanted changes don't stick.
28. As a player, I want a warning when leaving the editor with unsaved changes, so that I don't lose work.
29. As a player, I want to copy a built-in rudiment into the editor as a template, so that I can build variations quickly.
30. As a player, I want built-in rudiments to stay unchangeable, so that the default exercises can't be broken.
31. As a player, I want to duplicate my own pattern, so that I can create variations without losing the original.
32. As a player, I want to delete my own pattern after confirming, so that the list stays tidy.
33. As a player, I want saved runs of a deleted pattern to be kept, so that my practice history isn't lost.
34. As a player, I want to start practicing straight from the editor ("Practice"), so that I can try out a pattern right away.
35. As a player, I want the subdivision click to follow my pattern's grid (e.g. triplets), so that the metronome matches the exercise.
36. As a player, I want the game view to show my pattern with R/L, accents and grace notes exactly like a built-in rudiment, so that the practice feel is the same.
37. As a keyboard-only player, I want to operate the editor entirely with the keyboard, so that I don't have to keep switching between keyboard and mouse.
38. As a player with a small screen, I want long patterns to wrap or scroll per bar in the editor, so that the grid stays usable.
39. As a developer, I want custom patterns to use the same versioned `Pattern` format as the built-in rudiments, so that later export/import and levels work without conversion.
40. As a developer, I want the editing logic to be pure TypeScript without React and browser dependencies, so that it can be tested with Vitest and the UI stays swappable.
41. As a developer, I want a pattern loaded from storage to be validated, so that broken data doesn't crash the Sequencer.
42. As a later MP3 feature, I want to be able to load detected strokes into the editor as a pattern, so that detection errors can be fixed by hand (prepared for, not built).

## Implementation Decisions

**New core module: pattern editing (pure TS, no React and no browser APIs)**

- Holds an editing state (draft): name, time signature, subdivision, number of bars, plus a list of cells. Each cell is empty or contains a stroke with hand, an optional accent and an optional grace note.
- Interface, deliberately small:
  - Create a draft (empty, or with defaults 4/4, 16ths, 1 bar).
  - Load a draft from a `Pattern`. This fails or flags the pattern if notes don't sit on a single grid.
  - Editing operations: set or toggle a cell, toggle accent, set or remove a grace note, change time signature, subdivision and length, fill from a sticking string, clear.
  - Turn a draft into a `Pattern`, including validation.
  - Validate a `Pattern`. Also used when loading from storage.
- Operations are pure functions (draft in, new draft out) or an equivalent immutable model. The React view only holds the current draft.
- Changing the subdivision moves each stroke to the nearest cell of the new grid. Strokes that would collide or fall away are reported back so the UI can warn (user stories 17–18). The same goes for shortening the length.
- Grace notes are always on the opposite hand of the main stroke. This is the editor's rule, not a change to the model.
- Validation checks:
  - name not empty;
  - at least one stroke;
  - every `at` within `[0, lengthBeats)`;
  - no two notes at the same position;
  - notes sorted by `at`;
  - time signature and subdivision from the allowed set.
- The existing helper for sticking strings in the rudiments module is reused or moved into the new module, so there aren't two parsers.

**Pattern model**

- No format change. `Pattern` keeps `formatVersion: 1`. `lengthBeats` follows from time signature × number of bars, measured in quarter notes, as the Sequencer expects (`num * 4 / den` per bar).
- One subdivision per pattern. The model allows arbitrary `at` values. The editor only produces on-grid patterns and only opens those.
- The optional `instrument` field is not set by the editor.
- Custom patterns get an ID with a recognizable prefix (e.g. `custom-<uuid>`), so they never collide with built-in IDs.

**Storage (platform)**

- New IndexedDB store `patterns` (key: `id`). This requires bumping the database version. The upgrade must leave the existing stores `settings` and `runs` untouched.
- The storage contract gets these functions: list patterns, save a pattern (create/overwrite), delete a pattern.
- Patterns are validated after loading. Invalid ones are skipped and logged, not shown.
- Deleting a pattern leaves its runs (`runs`, index `patternId`) in place.

**UI / app state machine**

- New view `editor` in the existing view state machine (no router). It is opened with a new draft, a copy of a rudiment or an existing custom pattern.
- The start view lists built-in rudiments and custom patterns in separate groups and offers "New", "Edit", "Duplicate" and "Delete" for custom patterns, plus "Use as template" for rudiments.
- The app loads custom patterns at startup alongside the settings and resolves `RunConfig.patternId` against both sources. The game session already receives a complete `Pattern` and does not change.
- "Practice" in the editor saves first (or asks), then starts a run with the saved pattern.

## Testing Decisions

- **One seam:** the new pure-TS editing module in core. It is tested with Vitest. Storage (IndexedDB) and the React editor view stay untested, matching how the prototype has handled this so far.
- Good tests check only externally visible behavior through the module's interface: draft in → operation → resulting draft or `Pattern` or validation errors. They do not check internal data structures.
- Cases to test:
  - Draft → `Pattern` produces correct `at` values, `lengthBeats`, `subdivision` and `timeSignature` for 4/4 with 16ths, triplets, 6/8, 7/8 and multi-bar patterns.
  - `Pattern` → draft → `Pattern` is lossless for all four built-in rudiments (round trip).
  - Filling from a sticking string matches the existing rudiment definitions.
  - Changing the subdivision moves strokes correctly and reports collisions or lost strokes.
  - Shortening the length reports lost strokes.
  - Grace note is placed on the opposite hand.
  - Validation catches an empty name, no strokes, duplicate positions, positions out of range and unknown time signatures or subdivisions.
  - Off-grid patterns are rejected when loading into a draft.
- Prior art: the existing Vitest tests for the Sequencer, Judge and summary in core. They use `RUDIMENTS` as fixtures and test through the public interface.

## Out of Scope

- Export/import and sharing of patterns (file, link). Covered by the separate export/import feature.
- Levels (combining several patterns).
- Mixed subdivisions within one pattern (e.g. 16ths and triplets in the same bar).
- Multiple instruments/voices (`instrument` field).
- Judging grace notes and accents.
- Previewing the pattern in the editor without starting a run.
- Undo/redo in the editor.
- Pattern versioning for statistics: after a custom pattern is edited, old runs keep pointing to the same ID even though the pattern has changed.
- Loading MP3 detection results into the editor (user story 42 only prepares for this).
- Notation display (staff).

## Further Notes

- No `GLOSSARY.md` and no ADRs exist yet. The terms used (pattern, rudiment, sticking, accent, subdivision, time signature, grace note/flam/drag, run) follow `idea.md` and the code.
- Possible ADR: "Custom patterns use the unchanged `Pattern` format v1, one subdivision per pattern". Worth writing if a later decision on mixed subdivisions depends on it.
- The open question from `idea.md` about the concrete JSON format is answered in practice by `Pattern` v1. The editor does not change it.
- Editing a custom pattern that already has runs changes what "best scores per pattern" mean. As long as no statistics view exists, this has no visible effect. The statistics feature should take it into account.
