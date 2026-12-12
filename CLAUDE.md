# DrumHero

Browser game for practicing drum rudiments (Guitar-Hero style). Vite + React 19 + TypeScript, Vitest. Background/spec: `idea.md`. User-facing docs (German): `README.md`.

## Commands

- `npm run dev` – dev server (Chrome/Edge; Safari has no Web MIDI)
- `npm test` – Vitest (core only)
- `npm run typecheck` – `tsc -b`

Run `npm test` and `npm run typecheck` after changes.

Always stop any dev server you started (`npm run dev`, `vite preview`, …) once you're done with it. A leftover Vite process blocks the user's own `npm run dev` ("Found another Vite dev process for this project").

## Layout

Three layers; interfaces between them are in `src/core/contracts.ts`, data types in `src/core/model.ts`.

- `src/core/` – pure TS game logic, no React/browser APIs, each module has a `*.test.ts`. Key: `sequencer` (notes/clicks on the clock), `judge` (hit grading), `summary`/`scores` (results, highscores), `rudiments`, `patternEditor`, `composedSong`, `combo`, `handMeter`, `tempoFit` (played tempo from offsets), `midiPads`, `padNav`, `hitSounds`.
- `src/platform/` – browser APIs: `audio` (Web Audio, synthesized sounds), `keyboard`, `midi`, `storage` (IndexedDB, versioned stores).
- `src/ui/` – `App.tsx` is the view state machine (no router). `session.ts` wires sequencer/judge/audio/input for a run; `renderer.ts` draws the canvas per frame outside React. `*View.tsx` are screens; editing logic belongs in core, views only hold drafts.

Conventions: code, comments and UI text in English; project docs (README, specs, feature requests) in German. Persisted formats carry a `formatVersion`.

## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/` (one `spec.md` per feature). Unrefined ideas go to `FEATURE-REQUESTS.md` first. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root (neither exists yet). See `docs/agents/domain.md`.
