import type { ChallengeResult, Grade, HandTiming, RunRecord, RunTimeline, Settings, TempoSummary } from '../core/model';
import { PROFILE_LABEL } from '../core/profiles';
import { beatsChallenge, challengeLevelText, type ScoreEntry } from '../core/scores';
import { betterTier, bpmTier, maxStreak, suggestBpm, tierFor } from '../core/summary';
import type { RunConfig } from './App';
import { ResultTempo } from './ResultTempo';
import { ResultTimeline } from './ResultTimeline';
import { MODE_LABEL, ScoreHistory } from './ScoreHistory';

interface Props {
  record: RunRecord;
  /** Notes and bar positions of this run, for the per-bar timeline. */
  timeline: RunTimeline;
  /** Best accuracy of this pattern before this run; null if it is the first attempt. */
  previousBest: number | null;
  /** Best challenge level of this pattern before this run; null if there was none. */
  previousChallengeBest: ChallengeResult | null;
  /** Longest combo of this pattern before this run; null if there was none. */
  previousMaxCombo: number | null;
  /** All attempts of this pattern, including this run. */
  history: readonly ScoreEntry[];
  /** Name of a composed song by id, for challenge highscores set in a song. */
  songName: (id: string) => string | undefined;
  patternName: string;
  config: RunConfig;
  settings: Settings;
  saveError: string | null;
  onAgain: (bpm: number) => void;
  onBack: () => void;
}

const GRADES: Array<{ grade: Grade; label: string }> = [
  { grade: 'perfect', label: 'Perfect' },
  { grade: 'good', label: 'Good' },
  { grade: 'miss', label: 'Miss' },
];

function timingText(t: HandTiming): string {
  if (t.meanOffsetMs === null) return '–';
  const ms = Math.round(t.meanOffsetMs);
  const dir = ms < 0 ? 'early' : ms > 0 ? 'late' : 'on time';
  const spread = t.stdDevMs === null ? '' : ` (±${Math.round(t.stdDevMs)} ms spread)`;
  return `${Math.abs(ms)} ms ${dir}${spread}`;
}

const pctText = (pct: number) => `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)} %`;

/** Played tempo relative to the set one; with a constant tempo also in BPM. */
function tempoText(t: TempoSummary, bpm: number | null): string {
  const word = Math.abs(t.deviationPct) < 1 ? 'steady' : t.deviationPct > 0 ? 'rushing' : 'dragging';
  const played = bpm === null ? '' : ` ≈ ${(bpm * (1 + t.deviationPct / 100)).toFixed(1)} BPM`;
  return `${pctText(t.deviationPct)}${played} (${word})`;
}

export function ResultView({ record, timeline, previousBest, previousChallengeBest, previousMaxCombo, history, songName, patternName, config, settings, saveError, onAgain, onBack }: Props) {
  const s = record.summary;
  let suggestion: number | null = null;
  if (record.mode === 'fixed') {
    try {
      suggestion = suggestBpm(s, record.startBpm, settings);
    } catch {
      suggestion = null;
    }
  }
  const previousTier = previousBest === null ? null : tierFor(previousBest);
  const tierUp = previousTier !== null && betterTier(s.tier, previousTier);
  const maxCombo = s.maxStreak ?? maxStreak(record.judgements);

  return (
    <div className="panel panel-wide result">
      <p className="eyebrow">Result</p>
      <h1>{patternName}</h1>
      <p className="muted">
        {PROFILE_LABEL[record.profile]} · {MODE_LABEL[record.mode]} · {Math.round(record.startBpm)}
        {record.endBpm !== record.startBpm ? `→${Math.round(record.endBpm)}` : ''} BPM
      </p>

      <div className="result-body">
        <div className="score">
          <span className="score-tier">
            <span className={`tier tier-${s.tier}`}>{s.tier}</span>
            {tierUp && previousBest !== null && (
              <span className="tier-new-highscore">
                New highscore
                <span className="muted small">
                  previous best {previousTier} · {previousBest.toFixed(1)} %
                </span>
              </span>
            )}
          </span>
          <span className="accuracy">{s.accuracy.toFixed(1)} %</span>
          <span className="muted small">accuracy</span>
        </div>

        <table className="stats">
          <tbody>
            {record.mode === 'challenge' && (
              <tr>
                <td>Highest level passed</td>
                <td className={record.challenge ? `tier-${bpmTier(record.challenge.maxBpm)}` : undefined}>
                  {record.challenge ? challengeLevelText(record.challenge) : 'none yet'}
                </td>
              </tr>
            )}
            {GRADES.map(({ grade, label }) => (
              <tr key={grade}>
                <td className={`grade-${grade}`}>{label}</td>
                <td>{s.counts[grade]}</td>
              </tr>
            ))}
            <tr>
              <td>Max combo</td>
              <td>{maxCombo} in a row</td>
            </tr>
            <tr>
              <td>Total notes</td>
              <td>{s.totalNotes}</td>
            </tr>
            <tr>
              <td>Left hand</td>
              <td>{timingText(s.timing.L)}</td>
            </tr>
            <tr>
              <td>Right hand</td>
              <td>{timingText(s.timing.R)}</td>
            </tr>
            {s.tempo && (
              <>
                <tr>
                  <td>Tempo</td>
                  <td>{tempoText(s.tempo, record.startBpm === record.endBpm ? record.startBpm : null)}</td>
                </tr>
                {s.tempo.minDeviationPct !== null && s.tempo.maxDeviationPct !== null && (
                  <tr>
                    <td>Tempo range</td>
                    <td>
                      {pctText(s.tempo.minDeviationPct)} … {pctText(s.tempo.maxDeviationPct)}
                    </td>
                  </tr>
                )}
                <tr>
                  <td>Spread around tempo</td>
                  <td>±{Math.round(s.tempo.jitterMs)} ms</td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>

      {record.challenge && beatsChallenge(record.challenge, previousChallengeBest) && (
        <p className="new-highscore">
          New challenge highscore: {challengeLevelText(record.challenge)}!
          {previousChallengeBest ? ` Previous best: ${challengeLevelText(previousChallengeBest)}` : ''}
        </p>
      )}
      {previousBest !== null && s.accuracy > previousBest && !tierUp && (
        <p className="new-highscore">New highscore! Previous best: {previousBest.toFixed(1)} %</p>
      )}
      {previousMaxCombo !== null && maxCombo > previousMaxCombo && (
        <p className="new-highscore">
          New max combo: {maxCombo} in a row! Previous best: {previousMaxCombo}
        </p>
      )}
      {suggestion !== null && (
        <p className="suggestion">Nice! Try the next run at {suggestion} BPM.</p>
      )}
      {saveError && <p className="error">{saveError}</p>}

      <div className="buttons">
        {suggestion !== null && (
          <button className="primary" data-nav-default onClick={() => onAgain(suggestion)}>
            Again at {suggestion} BPM
          </button>
        )}
        <button
          className={suggestion === null ? 'primary' : ''}
          data-nav-default={suggestion === null ? true : undefined}
          onClick={() => onAgain(config.bpm)}
        >
          Again
        </button>
        <button data-nav-back onClick={onBack}>
          Back
        </button>
      </div>

      <ScoreHistory entries={history} songName={songName} />

      <ResultTempo timeline={timeline} judgements={record.judgements} />

      <ResultTimeline timeline={timeline} judgements={record.judgements} />
    </div>
  );
}
