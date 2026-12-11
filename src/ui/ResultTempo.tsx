import type { Judgement, RunTimeline } from '../core/model';
import { tempoCurve, timingPoint, type TimingPoint } from '../core/tempoFit';

// SVG coordinates match the accuracy timeline below, so bars line up.
const W = 640;
const H = 190;
const PAD = { top: 10, right: 16, bottom: 24, left: 40 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;
/** Deviations that count as steady and close, as in the live panel; the scale grows with the run's extremes. */
const STEADY_PCT = 1;
const CLOSE_PCT = 3;
const MIN_SCALE_PCT = 5;
const MAX_SCALE_PCT = 15;

/** Every k-th bar gets a label so that labels never crowd (always the first and last). */
function labelStep(bars: number): number {
  return [1, 2, 4, 8, 16, 32, 64].find((k) => bars / k <= 16) ?? Math.ceil(bars / 16);
}

/** Position in bars (bar index plus fraction) of a clock time. */
function barPosition(barStarts: readonly number[], time: number): number {
  const last = barStarts.length - 1;
  let i = 0;
  while (i < last - 1 && barStarts[i + 1] <= time) i++;
  const frac = (time - barStarts[i]) / (barStarts[i + 1] - barStarts[i]);
  return Math.max(0, Math.min(last, i + frac));
}

const pctLabel = (pct: number) => (pct === 0 ? '0' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}`);

/** Running tempo over the whole run (faster up, slower down), with bands for steady and close. */
export function ResultTempo({ timeline, judgements }: { timeline: RunTimeline; judgements: readonly Judgement[] }) {
  const bars = timeline.barStarts.length - 1;
  const noteOf = new Map(timeline.notes.map((n) => [n.index, n]));
  const points = judgements.map((j) => timingPoint(j, noteOf.get(j.noteIndex))).filter((p): p is TimingPoint => p !== null);
  const curve = tempoCurve(points);
  if (bars <= 0 || curve.length < 2) return null;

  const extreme = Math.max(...curve.map((s) => Math.abs(s.deviationPct)));
  const scale = Math.min(MAX_SCALE_PCT, Math.max(MIN_SCALE_PCT, Math.ceil(extreme / 5) * 5));
  const x = (bar: number) => PAD.left + (bar / bars) * PLOT_W;
  const y = (pct: number) => PAD.top + PLOT_H * (0.5 - Math.max(-scale, Math.min(scale, pct)) / (2 * scale));
  const grid = [scale, CLOSE_PCT, 0, -CLOSE_PCT, -scale];
  const labels = labelStep(bars);
  const path = curve.map((s, i) => `${i === 0 ? 'M' : 'L'}${x(barPosition(timeline.barStarts, s.time)).toFixed(1)},${y(s.deviationPct).toFixed(1)}`).join('');

  return (
    <section className="result-tempo">
      <div className="result-timeline-head">
        <span className="control-label">Tempo</span>
        <span className="muted small">Played tempo over the run · up = faster, down = slower</span>
      </div>
      <div className="score-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Played tempo over ${bars} bars, between ${pctLabel(Math.round(Math.min(...curve.map((s) => s.deviationPct))))} and ${pctLabel(Math.round(Math.max(...curve.map((s) => s.deviationPct))))} percent.`}>
          <rect className="tempo-band-close" x={PAD.left} width={PLOT_W} y={y(CLOSE_PCT)} height={y(-CLOSE_PCT) - y(CLOSE_PCT)} />
          <rect className="tempo-band-steady" x={PAD.left} width={PLOT_W} y={y(STEADY_PCT)} height={y(-STEADY_PCT) - y(STEADY_PCT)} />
          {grid.map((g) => (
            <g key={g}>
              <line className={g === 0 ? 'tempo-target' : 'score-grid'} x1={PAD.left} x2={W - PAD.right} y1={y(g)} y2={y(g)} />
              <text className="score-axis" x={PAD.left - 8} y={y(g)} dy="0.32em" textAnchor="end">
                {pctLabel(g)}
              </text>
            </g>
          ))}
          <path className="tempo-line" d={path} />
          {Array.from({ length: bars }, (_, bar) =>
            bar === 0 || bar === bars - 1 || (bar + 1) % labels === 0 ? (
              <text key={bar} className="score-axis" x={x(bar + 0.5)} y={H - 6} textAnchor="middle">
                {bar + 1}
              </text>
            ) : null,
          )}
        </svg>
      </div>
    </section>
  );
}
