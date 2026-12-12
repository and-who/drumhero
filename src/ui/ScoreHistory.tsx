import { useState } from 'react';
import type { RunMode } from '../core/model';
import { HISTORY_LENGTH, attempts, challengeHighscore, challengeLevelText, highscore, maxComboHighscore, recentScores, type ScoreEntry } from '../core/scores';
import { TIER_MIN, bpmTier } from '../core/summary';

// SVG coordinates; the chart scales with its container.
const W = 640;
const H = 200;
const PAD = { top: 14, right: 16, bottom: 26, left: 40 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;
// Grid lines at the tier boundaries; the log scale leaves enough room between them.
const GRID = [0, 50, 80, 90, 95, 100];
const LOG_RANGE = Math.log(101);

export const MODE_LABEL: Record<RunMode, string> = { fixed: 'Fixed', endless: 'Endless', challenge: 'Challenge' };

export function bpmText(e: ScoreEntry): string {
  const start = Math.round(e.startBpm);
  const end = Math.round(e.endBpm);
  return start === end ? `${start} BPM` : `${start}→${end} BPM`;
}

function dateText(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Highscore, max combo and a line chart of the accuracy of the last HISTORY_LENGTH attempts. The challenge
 * highscore may come from a song challenge the pattern was passed in (`songName` names the song).
 */
export function ScoreHistory({ entries, songName }: { entries: readonly ScoreEntry[]; songName: (id: string) => string | undefined }) {
  const [hover, setHover] = useState<number | null>(null);
  const best = highscore(entries);
  const challengeBest = challengeHighscore(entries);
  const comboBest = maxComboHighscore(entries);
  const challengeBox = challengeBest && (
    <div className="highscore">
      <span className="control-label">Challenge highscore</span>
      <span className={`highscore-value tier-${bpmTier(challengeBest.challenge.maxBpm)}`}>
        ▲ {challengeLevelText(challengeBest.challenge)}
      </span>
      <span className="muted small">
        {challengeBest.song !== undefined
          ? `in ${songName(challengeBest.song) ?? 'a song'}`
          : `from ${Math.round(challengeBest.startBpm)} BPM`}{' '}
        · {dateText(challengeBest.startedAt)}
      </span>
    </div>
  );
  if (!best) {
    return (
      <>
        {challengeBox && <div className="score-history-head">{challengeBox}</div>}
        <p className="muted small score-history-empty">No attempts yet. Play a run to set a highscore.</p>
      </>
    );
  }

  const count = attempts(entries).length;
  const recent = recentScores(entries);
  const firstAttempt = count - recent.length + 1;
  // Points are spread over the full width once there are HISTORY_LENGTH attempts; fewer stay left-aligned.
  const step = PLOT_W / (HISTORY_LENGTH - 1);
  const x = (i: number) => PAD.left + i * step;
  // Log scale on the distance to 100 %, so the upper range gets most of the height (95 % sits at ~39 %).
  const y = (acc: number) => PAD.top + PLOT_H * (Math.log(101 - Math.min(100, Math.max(0, acc))) / LOG_RANGE);
  const line = recent.map((e, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(e.accuracy)}`).join(' ');
  const hovered = hover === null ? null : recent[hover];

  return (
    <section className="score-history">
      <div className="score-history-head">
        <div className="highscore">
          <span className="control-label">Highscore</span>
          <span className="highscore-value">
            <span className={`tier tier-${best.tier}`}>{best.tier}</span>
            {best.accuracy.toFixed(1)} %
          </span>
          <span className="muted small">
            {bpmText(best)} · {dateText(best.startedAt)}
          </span>
        </div>
        {challengeBox}
        {comboBest && (
          <div className="highscore">
            <span className="control-label">Max combo</span>
            <span className="highscore-value">{comboBest.maxStreak} in a row</span>
            <span className="muted small">
              {bpmText(comboBest)} · {dateText(comboBest.startedAt)}
            </span>
          </div>
        )}
        <span className="muted small">
          {count} {count === 1 ? 'attempt' : 'attempts'}
          {count > recent.length ? ` · chart shows the last ${recent.length}` : ''}
        </span>
      </div>

      <div className="score-chart">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Accuracy of the last ${recent.length} attempts, from ${recent[0].accuracy.toFixed(1)} % to ${recent.at(-1)!.accuracy.toFixed(1)} %. Highscore ${best.accuracy.toFixed(1)} %.`}
          onMouseLeave={() => setHover(null)}
        >
          {/* Tier bands behind the grid, so the reached tier is visible at a glance. */}
          {TIER_MIN.map((t, i) => {
            const top = i === 0 ? 100 : TIER_MIN[i - 1].min;
            return (
              <rect
                key={t.tier}
                className={`score-band tier-fill-${t.tier}`}
                x={PAD.left}
                y={y(top)}
                width={PLOT_W}
                height={y(t.min) - y(top)}
              />
            );
          })}
          {GRID.map((g) => (
            <g key={g}>
              <line className="score-grid" x1={PAD.left} x2={W - PAD.right} y1={y(g)} y2={y(g)} />
              <text className="score-axis" x={PAD.left - 8} y={y(g)} dy="0.32em" textAnchor="end">
                {g}
              </text>
            </g>
          ))}
          <line className="score-best" x1={PAD.left} x2={W - PAD.right} y1={y(best.accuracy)} y2={y(best.accuracy)} />
          <text className="score-axis" x={W - PAD.right} y={y(best.accuracy)} dy="-0.45em" textAnchor="end">
            Best {best.accuracy.toFixed(1)}
          </text>
          {recent.map((_, i) =>
            i === 0 || i === recent.length - 1 || (firstAttempt + i) % 5 === 0 ? (
              <text key={i} className="score-axis" x={x(i)} y={H - 6} textAnchor="middle">
                #{firstAttempt + i}
              </text>
            ) : null,
          )}
          {hover !== null && <line className="score-crosshair" x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + PLOT_H} />}
          <path className="score-line" d={line} />
          {recent.map((e, i) => (
            <circle
              key={e.runId}
              className={e.runId === best.runId ? 'score-dot best' : 'score-dot'}
              cx={x(i)}
              cy={y(e.accuracy)}
              r={hover === i ? 6 : 4}
            />
          ))}
          {/* Hit targets: one full-height band per attempt, wider than the dot. */}
          {recent.map((e, i) => (
            <rect
              key={e.runId}
              className="score-hit"
              x={x(i) - step / 2}
              y={PAD.top}
              width={step}
              height={PLOT_H}
              onMouseEnter={() => setHover(i)}
            />
          ))}
        </svg>
        {hovered && hover !== null && (
          <div
            className="score-tooltip"
            style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(hovered.accuracy) / H) * 100}%` }}
          >
            <strong>
              #{firstAttempt + hover} · {hovered.accuracy.toFixed(1)} % ({hovered.tier})
            </strong>
            <span>
              {MODE_LABEL[hovered.mode]} · {bpmText(hovered)}
            </span>
            <span>Max combo {hovered.maxStreak}</span>
            <span>{dateText(hovered.startedAt)}</span>
          </div>
        )}
      </div>

      <table className="sr-only">
        <caption>Last {recent.length} attempts</caption>
        <thead>
          <tr>
            <th>Attempt</th>
            <th>Accuracy</th>
            <th>Tempo</th>
            <th>Max combo</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>
          {recent.map((e, i) => (
            <tr key={e.runId}>
              <td>{firstAttempt + i}</td>
              <td>{e.accuracy.toFixed(1)} %</td>
              <td>{bpmText(e)}</td>
              <td>{e.maxStreak}</td>
              <td>{dateText(e.startedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
