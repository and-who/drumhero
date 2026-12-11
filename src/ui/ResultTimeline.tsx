import { useState } from 'react';
import type { BarStats, Grade, Judgement, RunTimeline } from '../core/model';
import { barStats, tierFor } from '../core/summary';

// SVG coordinates; the charts scale with their container.
const W = 640;
const H = 150;
const PAD = { top: 10, right: 16, bottom: 24, left: 40 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;
const GRID = [0, 50, 100];

// Detail of one bar: a track per hand.
const DETAIL_H = 84;
const TRACK_H = 26;
const TRACK_GAP = 8;
const TRACK_Y = { L: 8, R: 8 + TRACK_H + TRACK_GAP } as const;

const GRADE_LABEL: Record<Grade, string> = { perfect: 'perfect', good: 'good', miss: 'miss', wrongHand: 'wrong hand' };

function countsText(s: BarStats): string {
  const parts = (Object.keys(GRADE_LABEL) as Grade[]).filter((g) => s.counts[g] > 0).map((g) => `${s.counts[g]} ${GRADE_LABEL[g]}`);
  const unjudged = s.totalNotes - Object.values(s.counts).reduce((a, b) => a + b, 0);
  if (unjudged > 0) parts.push(`${unjudged} not played`);
  return parts.join(' · ');
}

/** Every k-th bar gets a label so that labels never crowd (always the first and last). */
function labelStep(bars: number): number {
  return [1, 2, 4, 8, 16, 32, 64].find((k) => bars / k <= 16) ?? Math.ceil(bars / 16);
}

/** Lowest-accuracy bar (the first one on ties); null if no bar has notes. */
function worstBar(stats: readonly BarStats[]): number | null {
  let worst: BarStats | null = null;
  for (const s of stats) if (s.accuracy !== null && (worst === null || s.accuracy < worst.accuracy!)) worst = s;
  return worst?.bar ?? null;
}

/**
 * Accuracy per bar over the whole run, so weak passages stand out. Selecting a bar shows its notes
 * with their grades and where the strokes landed.
 */
export function ResultTimeline({ timeline, judgements }: { timeline: RunTimeline; judgements: readonly Judgement[] }) {
  const bars = timeline.barStarts.length - 1;
  const stats = barStats(judgements, timeline.notes, bars);
  const [hover, setHover] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(() => worstBar(stats));
  if (bars <= 0) return null;

  const step = PLOT_W / bars;
  const gap = step > 6 ? Math.min(4, step * 0.2) : 0;
  const x = (bar: number) => PAD.left + bar * step;
  const y = (acc: number) => PAD.top + PLOT_H * (1 - acc / 100);
  const labels = labelStep(bars);
  const shown = hover ?? selected;
  const shownStats = shown === null ? null : stats[shown];

  return (
    <section className="result-timeline">
      <div className="result-timeline-head">
        <span className="control-label">Timeline</span>
        <span className="muted small">
          Accuracy per bar · {bars} {bars === 1 ? 'bar' : 'bars'} · select a bar for details
        </span>
      </div>

      <div className="score-chart">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Accuracy per bar over ${bars} bars.`}
          onMouseLeave={() => setHover(null)}
        >
          {GRID.map((g) => (
            <g key={g}>
              <line className="score-grid" x1={PAD.left} x2={W - PAD.right} y1={y(g)} y2={y(g)} />
              <text className="score-axis" x={PAD.left - 8} y={y(g)} dy="0.32em" textAnchor="end">
                {g}
              </text>
            </g>
          ))}
          {stats.map((s) =>
            s.accuracy === null ? (
              <line
                key={s.bar}
                className="timeline-rest"
                x1={x(s.bar) + gap / 2}
                x2={x(s.bar) + step - gap / 2}
                y1={y(0) - 1}
                y2={y(0) - 1}
              />
            ) : (
              <rect
                key={s.bar}
                className={`timeline-bar tier-fill-${tierFor(s.accuracy)}${s.bar === selected ? ' selected' : ''}`}
                x={x(s.bar) + gap / 2}
                y={y(Math.max(s.accuracy, 2))}
                width={Math.max(1, step - gap)}
                height={y(0) - y(Math.max(s.accuracy, 2))}
              />
            ),
          )}
          {selected !== null && (
            <rect className="timeline-selection" x={x(selected)} y={PAD.top} width={step} height={PLOT_H} />
          )}
          {stats.map((s) =>
            s.bar === 0 || s.bar === bars - 1 || (s.bar + 1) % labels === 0 ? (
              <text key={s.bar} className="score-axis" x={x(s.bar) + step / 2} y={H - 6} textAnchor="middle">
                {s.bar + 1}
              </text>
            ) : null,
          )}
          {/* Hit targets: one full-height band per bar. */}
          {stats.map((s) => (
            <rect
              key={s.bar}
              className="score-hit"
              x={x(s.bar)}
              y={PAD.top}
              width={step}
              height={PLOT_H}
              onMouseEnter={() => setHover(s.bar)}
              onClick={() => setSelected(s.bar)}
            />
          ))}
        </svg>
        {hover !== null && (
          <div
            className="score-tooltip"
            style={{ left: `${((x(hover) + step / 2) / W) * 100}%`, top: `${(y(stats[hover].accuracy ?? 0) / H) * 100}%` }}
          >
            <strong>
              Bar {hover + 1} · {stats[hover].accuracy === null ? 'rest' : `${stats[hover].accuracy!.toFixed(0)} %`}
            </strong>
            {stats[hover].totalNotes > 0 && <span>{countsText(stats[hover])}</span>}
          </div>
        )}
      </div>

      {shownStats && (
        <div className="timeline-detail">
          <div className="timeline-detail-head">
            <button
              className="icon"
              disabled={selected === null || selected === 0}
              onClick={() => setSelected((b) => Math.max(0, (b ?? 0) - 1))}
              aria-label="Previous bar"
            >
              ‹
            </button>
            <strong>Bar {shownStats.bar + 1}</strong>
            <span className="muted small">
              {shownStats.accuracy === null ? 'rest' : `${shownStats.accuracy.toFixed(0)} % · ${countsText(shownStats)}`}
            </span>
            <button
              className="icon"
              disabled={selected === null || selected === bars - 1}
              onClick={() => setSelected((b) => Math.min(bars - 1, (b ?? 0) + 1))}
              aria-label="Next bar"
            >
              ›
            </button>
          </div>
          <BarDetail timeline={timeline} judgements={judgements} bar={shownStats.bar} />
        </div>
      )}

      <table className="sr-only">
        <caption>Accuracy per bar</caption>
        <thead>
          <tr>
            <th>Bar</th>
            <th>Accuracy</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => (
            <tr key={s.bar}>
              <td>{s.bar + 1}</td>
              <td>{s.accuracy === null ? 'rest' : `${s.accuracy.toFixed(0)} %`}</td>
              <td>{countsText(s)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** The notes of one bar on a track per hand, in their grade color, with a tick where each stroke landed. */
function BarDetail({ timeline, judgements, bar }: { timeline: RunTimeline; judgements: readonly Judgement[]; bar: number }) {
  const start = timeline.barStarts[bar];
  const end = timeline.barStarts[bar + 1];
  const trackX = PAD.left;
  const trackW = PLOT_W;
  // Notes are inset so strokes just before the first or after the last note still fit on the track.
  const inset = 16;
  const xAt = (t: number) =>
    Math.min(trackX + trackW, Math.max(trackX, trackX + inset + ((t - start) / (end - start)) * (trackW - 2 * inset)));
  const byNote = new Map(judgements.map((j) => [j.noteIndex, j]));
  const notes = timeline.notes.filter((n) => n.bar === bar);

  return (
    <svg className="timeline-detail-chart" viewBox={`0 0 ${W} ${DETAIL_H}`} role="img" aria-label={`Notes of bar ${bar + 1}`}>
      {(['L', 'R'] as const).map((hand) => (
        <g key={hand}>
          <rect className="timeline-track" x={trackX} y={TRACK_Y[hand]} width={trackW} height={TRACK_H} rx={4} />
          <text className="score-axis" x={trackX - 8} y={TRACK_Y[hand] + TRACK_H / 2} dy="0.32em" textAnchor="end">
            {hand}
          </text>
        </g>
      ))}
      {notes.map((n) => {
        const j = byNote.get(n.index);
        const cx = xAt(n.time);
        const cy = TRACK_Y[n.hand] + TRACK_H / 2;
        const hitX = j?.offsetMs != null ? xAt(n.time + j.offsetMs / 1000) : null;
        return (
          <g key={n.index} className={`timeline-note grade-fill-${j?.grade ?? 'none'}`}>
            {hitX !== null && <line className="timeline-offset" x1={cx} x2={hitX} y1={cy} y2={cy} />}
            {hitX !== null && <line className="timeline-stroke" x1={hitX} x2={hitX} y1={cy - TRACK_H / 2 + 2} y2={cy + TRACK_H / 2 - 2} />}
            <circle cx={cx} cy={cy} r={n.accent ? 8 : 6}>
              <title>
                {n.hand} · {j ? GRADE_LABEL[j.grade] : 'not played'}
                {j?.offsetMs != null ? ` · ${Math.abs(Math.round(j.offsetMs))} ms ${j.offsetMs < 0 ? 'early' : 'late'}` : ''}
              </title>
            </circle>
          </g>
        );
      })}
      <text className="score-axis" x={trackX} y={DETAIL_H - 4}>
        Circles: notes in their grade color · ticks: where the stroke landed
      </text>
    </svg>
  );
}
