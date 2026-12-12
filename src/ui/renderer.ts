// Canvas renderer for the game view. Runs on requestAnimationFrame, reads a GameFrame snapshot
// each frame and never touches React.
import { approachHeat, comboIntensity, emptyCombo, notePhase, noteStreakFx, streakHeat, updateCombo, type Combo } from '../core/combo';
import type { GameFrame } from '../core/contracts';
import { emptyHandMeter, handMeterScore, updateHandMeter, type HandMeter } from '../core/handMeter';
import { windowsOf } from '../core/profiles';
import { emptyTempoTrack, timingPoint, updateTempoTrack, type TempoTrack } from '../core/tempoFit';
import {
  DEFAULT_SETTINGS,
  type Grade,
  type Hand,
  type Judgement,
  type PatternMarker,
  type PlannedChange,
  type ScheduledNote,
  type TimingWindows,
} from '../core/model';
import {
  firstNoteOfBar,
  type Announcement,
  type HighscoreFlash,
  type PartStart,
  type PatternWarning,
  type SoloSpan,
  type Stroke,
  type Timeline,
} from './session';
import { readGameTheme, type GameTheme } from './theme';

type RenderFrame = GameFrame & {
  firstBarTime?: number;
  countInTime?: number;
  strokes?: readonly Stroke[];
  timeline?: Timeline | null;
  patternMarkers?: readonly PatternMarker[];
  patternWarnings?: readonly PatternWarning[];
  soloSpans?: readonly SoloSpan[];
  windows?: TimingWindows;
  position?: { bar: number; frac: number } | null;
  paused?: boolean;
  announcement?: Announcement | null;
  challenge?: boolean;
  highscore?: HighscoreFlash | null;
  tempoTarget?: number | null;
};

/** Where the minimap rows were drawn in the last frame (CSS px), for clicks; written by the renderer. */
export interface MinimapLayout {
  x: number;
  w: number;
  rows: Array<{ bar: number; y: number; h: number }>;
}

/** Shared between the renderer and the view: the renderer writes the minimap layout, the view the hovered bar. */
export interface RenderState {
  minimap: MinimapLayout | null;
  hoverBar: number | null;
}

/** The minimap bar at a point (CSS px of the canvas), or null. */
export function minimapBarAt(layout: MinimapLayout | null, x: number, y: number): number | null {
  if (!layout || x < layout.x || x > layout.x + layout.w) return null;
  return layout.rows.find((r) => y >= r.y && y < r.y + r.h)?.bar ?? null;
}

const GRADE_LABEL: Record<Grade, string> = {
  perfect: 'Perfect',
  good: 'Good',
  miss: 'Miss',
};

/** Opacity of the canvas background gradient; the rest is the page backdrop showing through. */
const BACKDROP_ALPHA = 0.55;
/** Seconds a judged note takes to fade out after its time passed. */
const FADE_SEC = 0.35;
/** Seconds a judgement text stays visible. */
const FEEDBACK_SEC = 0.7;
/** Grace notes are drawn this far before their main note. */
const GRACE_OFFSET_SEC = 0.045;
/** Seconds the lane flashes after a stroke. */
const STROKE_FLASH_SEC = 0.22;
/** Seconds the timing mark of a stroke stays visible. */
const STROKE_MARK_SEC = 0.6;
/** Minimap: the current bar sits this far down the visible rows. */
const MINIMAP_CURRENT_ROW = 1 / 3;
const MINIMAP_MIN_WIDTH = 150;
const MINIMAP_MAX_WIDTH = 460;
/** Below the transport buttons and the volume controls in the top left corner. */
const MINIMAP_TOP = 236;
/** Room below the minimap for the debug line. */
const MINIMAP_BOTTOM = 44;
/** Track height per hand: other bars, and the current bar (drawn enlarged). */
const MINIMAP_TRACK_H = 10;
const MINIMAP_CURRENT_TRACK_H = 26;
/** Timing meters: half height of the scale (offset ±missMs), width, gap to the lane, and how long a perfect lights up. */
const METER_HALF_H = 160;
const METER_W = 30;
const METER_GAP = 30;
/** Room the left meter with its labels needs between the minimap and the lane. */
const METER_SPACE = 100;
const METER_PERFECT_FLASH_SEC = 0.35;
/** Seconds the tick of the latest stroke fades from full to its resting opacity. */
const METER_TICK_SEC = 1;
/** Seconds the tempo-up banner and HUD highlight stay visible after the BPM rises. */
const TEMPO_FLASH_SEC = 2.2;
/** How much the BPM grows when the tempo changes. */
const BPM_PULSE = 0.25;
/** Room for the tempo buttons right of the BPM (gap, buttons, gap; see `.game-tempo` in styles.css). */
const TEMPO_BUTTONS_W = 48;
/** Announcement text: font size from far ahead to the change, and how long it fades out after it. */
const ANNOUNCE_MIN_PX = 16;
const ANNOUNCE_MAX_PX = 56;
const ANNOUNCE_FADE_SEC = 0.4;
/** Opacity of the warning tint on the lanes at the pattern change (it fades in toward it). */
const WARNING_ALPHA = 0.35;
/** Tint of the lanes over a solo bar. */
const SOLO_ALPHA = 0.14;
/** Seconds the new-highscore flash stays visible. */
const HIGHSCORE_FLASH_SEC = 2.8;

/** Right column, mirroring the minimap: the tempo panel on top, the combo meter below it. */
const SIDE_TOP = 24;
/**
 * Lanes in perspective: the inner edges run parallel along the center, the outer edges flare out
 * toward the bottom, so the notes seem to come closer. Width at the hit line (max), the width at the
 * top relative to it, and the gap between the lanes.
 */
const LANE_HIT_W = 230;
const LANE_TOP_SCALE = 0.4;
const LANE_GAP = 12;
/** Notes enter this far above the top edge, so they slide in instead of popping up. */
const LANE_ENTRY_PX = 40;
const SIDE_MARGIN = 28;
const SIDE_GAP = 20;
/** Height of the combo meter (label row and bar) and of its bar. */
const COMBO_H = 170;
const COMBO_BAR_H = 72;
/** Below this height the tempo panel is not drawn. */
const TEMPO_MIN_H = 260;
/** The tempo graph shows this many beats back. */
const TEMPO_GRAPH_BEATS = 16;
/** Graph scale ±%, and the deviations that count as steady (green) and close (yellow). */
const TEMPO_GRAPH_PCT = 5;
const TEMPO_STEADY_PCT = 1;
const TEMPO_CLOSE_PCT = 3;

/** Per-hand timing meters, the combo (null = combo mode off) and the judgements already folded into them. */
interface Meters {
  hands: Record<Hand, HandMeter>;
  combo: Combo | null;
  /** Running tempo fit over the latest strokes (see core/tempoFit.ts). */
  tempo: TempoTrack;
  seen: Set<number>;
  /** Latest judgement per lane and the frame time it appeared, for the feedback text. */
  feedback: Record<Hand, { judgement: Judgement; at: number } | null>;
  streakFx: StreakFx;
}

/** Shown state of the streak effect on the combo label and number (see `streakHeat` in core/combo.ts). */
interface StreakFx {
  /** Smoothed heat 0..1. */
  heat: number;
  /** Smoothed strength 0..1 of the effects on the falling notes (see `noteStreakFx`). */
  noteHeat: number;
  /** Streak at the last update and the frame time of that update (null before the first one). */
  streak: number;
  at: number | null;
  /** Frame time the streak last grew, for the pop of the number. */
  grewAt: number;
}

/** Lane geometry at a height y (CSS px); see LANE_HIT_W. */
interface Lanes {
  /** Width at the hit line. */
  hitW: number;
  /** Width at height y. */
  w(y: number): number;
  /** Left edge of a lane at height y. */
  x(hand: Hand, y: number): number;
  /** Size at height y relative to the hit line, for notes and marks on the lanes. */
  scale(y: number): number;
  /** Height of a note `dt` seconds before the hit line (negative: after it). */
  yAt(dt: number): number;
}

/**
 * The lanes meet at a vanishing point above the screen. A note moves toward the viewer at a constant
 * speed, so on screen its distance to the vanishing point grows like 1 / depth: slow and close
 * together far away, faster near the hit line. `leadTimeSec` ahead it is just above the top edge.
 */
function laneGeometry(w: number, hitY: number, leadTimeSec: number): Lanes {
  const hitW = Math.min(LANE_HIT_W, w / 4.4);
  const topW = hitW * LANE_TOP_SCALE;
  const width = (y: number) => topW + ((hitW - topW) * y) / hitY;
  const vanishY = (-topW * hitY) / (hitW - topW);
  const hitDist = hitY - vanishY;
  const entryDist = -LANE_ENTRY_PX - vanishY;
  // Depth per second, relative to the depth of the hit line.
  const k = (hitDist / entryDist - 1) / leadTimeSec;
  return {
    hitW,
    w: (y) => width(Math.max(-LANE_ENTRY_PX, y)),
    x: (hand, y) => (hand === 'L' ? w / 2 - LANE_GAP / 2 - width(Math.max(-LANE_ENTRY_PX, y)) : w / 2 + LANE_GAP / 2),
    scale: (y) => width(Math.max(-LANE_ENTRY_PX, y)) / hitW,
    // Past the hit line the depth approaches zero; the clamp keeps fading notes on a finite path.
    yAt: (dt) => vanishY + hitDist / Math.max(0.2, 1 + dt * k),
  };
}

/** Traces a lane as a closed path from y0 to y1. */
function lanePath(ctx: CanvasRenderingContext2D, lanes: Lanes, hand: Hand, y0: number, y1: number): void {
  ctx.beginPath();
  ctx.moveTo(lanes.x(hand, y0), y0);
  ctx.lineTo(lanes.x(hand, y0) + lanes.w(y0), y0);
  ctx.lineTo(lanes.x(hand, y1) + lanes.w(y1), y1);
  ctx.lineTo(lanes.x(hand, y1), y1);
  ctx.closePath();
}

export interface RendererOptions {
  /** Combo mode (see core/combo.ts): draws the combo meter and the combo effects. */
  combo: boolean;
}

/** Last tempo change seen by the renderer, for the tempo banner. */
interface TempoChange {
  lastBpm: number | null;
  changedAt: number;
  delta: number;
}

export function startRenderer(
  canvas: HTMLCanvasElement,
  getFrame: () => GameFrame,
  state: RenderState = { minimap: null, hoverBar: null },
  options: RendererOptions = { combo: true },
): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context not available');
  let raf = 0;
  let running = true;
  // The theme cannot change during a run, so it is resolved once.
  const theme = readGameTheme(canvas);
  const tempo: TempoChange = { lastBpm: null, changedAt: -Infinity, delta: 0 };
  const meters: Meters = {
    hands: { L: emptyHandMeter(), R: emptyHandMeter() },
    combo: options.combo ? emptyCombo() : null,
    tempo: emptyTempoTrack(),
    seen: new Set(),
    feedback: { L: null, R: null },
    streakFx: { heat: 0, noteHeat: 0, streak: 0, at: null, grewAt: -Infinity },
  };
  // The combo effects outside the canvas (pulsing borders, screen edge) follow `--combo-pulse` in CSS,
  // the controls above the minimap take its width from `--minimap-width`, the tempo buttons sit
  // right of the BPM at `--bpm-width`.
  const host = canvas.parentElement;
  let lastPulse = '';
  let lastMinimapW = '';
  let lastBpmW = '';

  const draw = () => {
    if (!running) return;
    raf = requestAnimationFrame(draw);

    // Keep the backing store in sync with the CSS size and devicePixelRatio.
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    const pw = Math.round(cssW * dpr);
    const ph = Math.round(cssH * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const frame = getFrame() as RenderFrame;
    const out = render(ctx, cssW, cssH, frame, tempo, meters, theme, state);
    const pulse = out.pulse.toFixed(3);
    if (host && pulse !== lastPulse) host.style.setProperty('--combo-pulse', pulse);
    lastPulse = pulse;
    const minimapW = out.minimapW === null ? '' : `${Math.round(out.minimapW)}px`;
    if (host && minimapW !== lastMinimapW) {
      if (minimapW) host.style.setProperty('--minimap-width', minimapW);
      else host.style.removeProperty('--minimap-width');
    }
    lastMinimapW = minimapW;
    const bpmW = `${Math.round(out.bpmW)}px`;
    if (host && bpmW !== lastBpmW) host.style.setProperty('--bpm-width', bpmW);
    lastBpmW = bpmW;
  };
  raf = requestAnimationFrame(draw);

  return () => {
    running = false;
    cancelAnimationFrame(raf);
  };
}

function render(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  f: RenderFrame,
  tempo: TempoChange,
  meters: Meters,
  theme: GameTheme,
  state: RenderState,
): { pulse: number; minimapW: number | null; bpmW: number } {
  const { now, leadTimeSec } = f;
  const bpm = Math.round(f.bpm);
  if (tempo.lastBpm !== null && bpm !== tempo.lastBpm && !f.countIn) {
    tempo.changedAt = now;
    tempo.delta = bpm - tempo.lastBpm;
  }
  tempo.lastBpm = bpm;
  const tempoAge = now - tempo.changedAt;
  const tempoFlash = tempoAge >= 0 && tempoAge < TEMPO_FLASH_SEC ? 1 - tempoAge / TEMPO_FLASH_SEC : 0;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, theme.bgTop);
  bg.addColorStop(1, theme.bgBottom);
  // Partly transparent, so the page backdrop (and its slow drift) shows behind the lanes.
  ctx.clearRect(0, 0, w, h);
  ctx.globalAlpha = BACKDROP_ALPHA;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;

  // The hit line sits on the center line of the timing meters, which take the room below it.
  const meterHalfH = Math.min(METER_HALF_H, Math.max(60, (h - 260) / 2));
  const hitY = h - meterHalfH - 40;
  const lanes = laneGeometry(w, hitY, leadTimeSec);
  // Outer edges of the lanes at the bottom, where they are widest.
  const outerL = lanes.x('L', h);
  const outerR = lanes.x('R', h) + lanes.w(h);
  const yOf = (t: number) => lanes.yAt(t - now);
  updateMeters(meters, f);
  if (meters.combo) updateStreakFx(meters.streakFx, meters.combo, now);
  const pulse = comboPulse(meters.combo, f);

  // Horizon band behind the hit line
  const band = ctx.createLinearGradient(0, hitY - 160, 0, hitY + 60);
  band.addColorStop(0, 'transparent');
  band.addColorStop(0.75, theme.horizon);
  band.addColorStop(1, 'transparent');
  ctx.fillStyle = band;
  ctx.fillRect(0, hitY - 160, w, 220);

  // Lanes
  for (const hand of ['L', 'R'] as const) {
    lanePath(ctx, lanes, hand, -1, h + 1);
    ctx.fillStyle = theme.lane;
    ctx.fill();
    ctx.strokeStyle = theme.laneBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    if (pulse > 0) {
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = theme[hand];
      ctx.shadowColor = theme[hand];
      ctx.shadowBlur = 28 * pulse;
      ctx.lineWidth = 1 + 3 * pulse;
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = theme[hand];
    ctx.font = `700 22px ${theme.fontDisplay}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hand, lanes.x(hand, hitY + 50) + lanes.w(hitY + 50) / 2, hitY + 50);
  }

  drawSoloSpans(ctx, f, lanes, h, yOf, theme);
  drawPatternWarnings(ctx, f, lanes, h, yOf, theme);
  drawStrokeFlashes(ctx, f, lanes, hitY, theme);
  drawPatternMarkers(ctx, f, lanes, hitY, yOf, theme);
  drawTempoMarkers(ctx, f, lanes, hitY, yOf, theme);

  // Hit line
  ctx.save();
  ctx.shadowColor = theme.hitLine;
  ctx.shadowBlur = theme.glow + 32 * pulse;
  ctx.strokeStyle = theme.hitLine;
  ctx.lineWidth = 3 + 3 * pulse;
  ctx.beginPath();
  ctx.moveTo(lanes.x('L', hitY) - 14, hitY);
  ctx.lineTo(lanes.x('R', hitY) + lanes.w(hitY) + 14, hitY);
  ctx.stroke();
  ctx.restore();

  // Notes (draw later notes first so earlier ones end up on top)
  const noteFx = meters.combo ? meters.streakFx.noteHeat : 0;
  for (let i = f.visibleNotes.length - 1; i >= 0; i--) {
    const note = f.visibleNotes[i];
    drawNote(ctx, note, f.judged.get(note.index), now, lanes, yOf, theme, noteFx, pulse);
  }

  drawStrokeMarks(ctx, f, lanes, yOf, theme);

  const windows = f.windows ?? windowsOf(DEFAULT_SETTINGS);
  drawHandMeter(ctx, meters.hands.L, windows, now, lanes, hitY, meterHalfH, 'L', theme);
  drawHandMeter(ctx, meters.hands.R, windows, now, lanes, hitY, meterHalfH, 'R', theme);
  const sideW = Math.min(MINIMAP_MAX_WIDTH, w - SIDE_MARGIN - outerR - METER_SPACE);
  if (sideW >= MINIMAP_MIN_WIDTH) {
    const sideX = w - SIDE_MARGIN - sideW;
    const bottom = h - 24;
    if (meters.combo) drawComboMeter(ctx, meters.combo, meters.streakFx, now, pulse, { x: sideX, y: bottom - COMBO_H, w: sideW, h: COMBO_H }, theme);
    const tempoBottom = meters.combo ? bottom - COMBO_H - SIDE_GAP : bottom;
    if (tempoBottom - SIDE_TOP >= TEMPO_MIN_H) {
      drawTempoPanel(ctx, meters.tempo, f, { x: sideX, y: SIDE_TOP, w: sideW, h: tempoBottom - SIDE_TOP }, theme);
    }
  }

  // Judgement feedback, one text per lane so it stays put while the other hand plays
  for (const hand of ['L', 'R'] as const) {
    const fb = meters.feedback[hand];
    const age = fb ? now - fb.at : Infinity;
    if (!fb || age > FEEDBACK_SEC) continue;
    ctx.globalAlpha = Math.max(0, 1 - age / FEEDBACK_SEC);
    ctx.fillStyle = theme[fb.judgement.grade];
    ctx.font = `700 24px ${theme.fontUi}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const y = hitY - 34 - age * 30;
    ctx.fillText(feedbackText(fb.judgement), lanes.x(hand, y) + lanes.w(y) / 2, y);
    ctx.globalAlpha = 1;
  }

  // HUD (the BPM lights up and pulses right after a tempo change)
  ctx.save();
  ctx.font = `700 34px ${theme.fontDisplay}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const bpmText = `${bpm} BPM`;
  // Room for the BPM at its largest pulse; the tempo buttons (HTML) follow, the delta after them.
  const bpmW = ctx.measureText(bpmText).width * (1 + BPM_PULSE);
  // A manual tempo change shows where it is heading right away; the flash follows when it happens.
  const target = f.tempoTarget == null ? null : Math.round(f.tempoTarget);
  const pending = target !== null && target !== bpm;
  if (pending) {
    ctx.font = `700 22px ${theme.fontDisplay}`;
    ctx.fillStyle = target < bpm ? theme.miss : theme.hitLine;
    ctx.fillText(`${deltaText(target - bpm).slice(2)} → ${target}`, 28 + bpmW + TEMPO_BUTTONS_W, 32);
    ctx.font = `700 34px ${theme.fontDisplay}`;
  }
  if (tempoFlash > 0) {
    const pulse = 1 + BPM_PULSE * Math.max(0, 1 - tempoAge / 0.4);
    ctx.translate(28, 24);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = theme.hitLine;
    ctx.shadowColor = theme.hitLine;
    ctx.shadowBlur = Math.max(theme.glow, 12) * tempoFlash;
    ctx.fillText(bpmText, 0, 0);
    ctx.shadowBlur = 0;
    ctx.font = `700 22px ${theme.fontDisplay}`;
    ctx.globalAlpha = pending ? 0 : tempoFlash;
    ctx.fillText(deltaText(tempo.delta), (bpmW + TEMPO_BUTTONS_W) / pulse, 8);
  } else {
    ctx.fillStyle = theme.text;
    ctx.fillText(bpmText, 28, 24);
  }
  ctx.restore();
  ctx.fillStyle = theme.muted;
  ctx.font = `600 18px ${theme.fontUi}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const intro = f.countInTime !== undefined && now < f.countInTime;
  const total = f.timeline?.totalBars;
  ctx.fillText(f.paused ? 'Paused' : intro ? 'Intro' : f.countIn ? 'Count-in' : `Bar ${f.bar + 1}${total ? ` / ${total}` : ''}`, 28, 68);

  const minimapW = Math.min(MINIMAP_MAX_WIDTH, outerL - 28 - METER_SPACE);
  state.minimap =
    f.timeline && minimapW >= MINIMAP_MIN_WIDTH
      ? drawMinimap(ctx, f, f.timeline, { x: 28, y: MINIMAP_TOP, w: minimapW, h: h - MINIMAP_TOP - MINIMAP_BOTTOM }, state.hoverBar, theme)
      : null;

  if (!f.paused && !f.countIn) drawAnnouncement(ctx, w, h, f, theme);
  if (tempoFlash > 0) drawTempoBanner(ctx, w, h, bpm, tempo.delta, tempoAge, theme);
  if (f.highscore) drawHighscoreFlash(ctx, w, h, f.highscore, now, theme);

  if (f.paused) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = theme.bgBottom;
    ctx.fillRect(outerL - 16, 0, outerR - outerL + 32, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 72px ${theme.fontDisplay}`;
    ctx.fillText('Paused', w / 2, h / 2 - 60);
    ctx.fillStyle = theme.muted;
    ctx.font = `600 18px ${theme.fontUi}`;
    const bar = (f.position?.bar ?? 0) + 1;
    ctx.fillText(`Resume continues at bar ${bar} after a count-in.`, w / 2, h / 2);
    ctx.fillText('Or click a bar in the timeline to practice from there.', w / 2, h / 2 + 28);
    ctx.restore();
  } else if (f.countIn) {
    const beatSec = 60 / f.bpm;
    const remaining =
      f.firstBarTime !== undefined && Number.isFinite(f.firstBarTime)
        ? Math.ceil((f.firstBarTime - now) / beatSec)
        : null;
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 96px ${theme.fontDisplay}`;
    ctx.fillText(!intro && remaining !== null && remaining > 0 ? String(remaining) : 'Get ready', w / 2, h / 2 - 60);
  }
  return { pulse, minimapW: minimapW >= MINIMAP_MIN_WIDTH ? minimapW : null, bpmW };
}

/**
 * Strength 0..1 of the combo effects in this frame. It pulses on every target note while playing and
 * stays at its steady glow during a count-in or a pause.
 */
function comboPulse(combo: Combo | null, f: RenderFrame): number {
  if (!combo) return 0;
  const playing = !f.paused && !f.countIn;
  return comboIntensity(combo, playing ? notePhase(f.visibleNotes, f.now) : 1);
}

/** Seconds the in-a-row number pops after each perfect stroke. */
const STREAK_POP_SEC = 0.12;

/** Moves the shown streak heat toward the current streak and notes when the streak grew. */
function updateStreakFx(fx: StreakFx, combo: Combo, now: number): void {
  const dt = fx.at === null ? 0 : now - fx.at;
  fx.heat = approachHeat(fx.heat, streakHeat(combo.streak), dt);
  fx.noteHeat = approachHeat(fx.noteHeat, noteStreakFx(combo.streak), dt);
  if (combo.streak > fx.streak) fx.grewAt = now;
  fx.streak = combo.streak;
  fx.at = now;
}

/**
 * Combo level as a horizontal bar filling from the left, with the current run of perfect strokes and
 * the run's max combo above it. The label and the number heat up with the streak: they grow, glow
 * and turn to the perfect color, the number pops on every perfect stroke and trembles on long streaks.
 */
function drawComboMeter(
  ctx: CanvasRenderingContext2D,
  combo: Combo,
  fx: StreakFx,
  now: number,
  pulse: number,
  box: { x: number; y: number; w: number; h: number },
  theme: GameTheme,
): void {
  const barY = box.y + box.h - COMBO_BAR_H;
  const r = COMBO_BAR_H / 2;
  ctx.save();
  drawPanelBackground(ctx, box.x, barY, box.w, COMBO_BAR_H, r, theme);
  if (combo.level > 0) {
    const fillW = Math.max(COMBO_BAR_H, box.w * combo.level);
    ctx.fillStyle = theme.perfect;
    ctx.shadowColor = theme.perfect;
    ctx.shadowBlur = theme.glow + 24 * pulse;
    roundRect(ctx, box.x, barY, fillW, COMBO_BAR_H, r);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  const heat = fx.heat;
  const popAge = now - fx.grewAt;
  const pop = popAge >= 0 ? Math.exp(-popAge / STREAK_POP_SEC) : 0;
  // Above 70 % heat the number starts to tremble, up to 2 px at full heat.
  const shake = Math.max(0, (heat - 0.7) / 0.3) * 2;
  const labelY = barY - 10;
  const base = pulse > 0 ? theme.perfect : theme.text;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.text;
  ctx.font = `600 18px ${theme.fontUi}`;
  ctx.fillText(`MAX ${combo.maxStreak}`, box.x + 4, labelY - 34);
  ctx.font = `700 26px ${theme.fontUi}`;
  drawHeatedText(ctx, 'COMBO', box.x + 4, labelY, 1 + 0.15 * heat + 0.05 * pop * heat, heat, pop, base, theme);
  ctx.textAlign = 'right';
  ctx.font = `600 18px ${theme.fontUi}`;
  const suffix = ' IN A ROW';
  drawHeatedText(ctx, suffix, box.x + box.w - 4, labelY - 4, 1, heat, 0, base, theme);
  const suffixW = ctx.measureText(suffix).width;
  ctx.font = `700 64px ${theme.fontDisplay}`;
  const jitter = shake * Math.sin(now * 53);
  drawHeatedText(
    ctx,
    String(combo.streak),
    box.x + box.w - 4 - suffixW - 6 + jitter,
    labelY + 6 + shake * Math.cos(now * 41),
    1 + 0.3 * heat + pop * (0.06 + 0.12 * heat),
    heat,
    pop,
    base,
    theme,
  );
  ctx.restore();
}

/**
 * Text scaled by `scale` around its anchor (the current align and baseline), in `base` color with the
 * perfect color and its glow laid over it as strong as `heat`; `pop` adds a flash of extra glow.
 */
function drawHeatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  scale: number,
  heat: number,
  pop: number,
  base: string,
  theme: GameTheme,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = base;
  ctx.fillText(text, 0, 0);
  if (heat > 0.01) {
    ctx.globalAlpha = Math.min(1, heat * 1.5);
    ctx.fillStyle = theme.perfect;
    ctx.shadowColor = theme.perfect;
    ctx.shadowBlur = theme.glow + 30 * heat + 16 * pop * heat;
    ctx.fillText(text, 0, 0);
  }
  ctx.restore();
}

/** Opaque-ish panel behind the side meters, so they stay readable over the background. */
function drawPanelBackground(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, theme: GameTheme): void {
  roundRect(ctx, x, y, w, h, r);
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = theme.bgBottom;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.lane;
  ctx.fill();
  ctx.strokeStyle = theme.laneBorder;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/**
 * Played tempo of the latest strokes, independent of the pattern: the deviation from the set tempo,
 * the played BPM, a graph of the deviation over the last beats (faster up, slower down) and the
 * constant offset and spread around the played tempo.
 */
function drawTempoPanel(
  ctx: CanvasRenderingContext2D,
  track: TempoTrack,
  f: RenderFrame,
  box: { x: number; y: number; w: number; h: number },
  theme: GameTheme,
): void {
  const fit = track.current;
  const colorOf = (pct: number) =>
    Math.abs(pct) < TEMPO_STEADY_PCT ? theme.perfect : Math.abs(pct) < TEMPO_CLOSE_PCT ? theme.good : theme.miss;
  const pad = 18;
  const innerW = box.w - pad * 2;
  ctx.save();
  drawPanelBackground(ctx, box.x, box.y, box.w, box.h, 14, theme);

  const left = box.x + pad;
  let y = box.y + pad;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = theme.text;
  ctx.font = `700 20px ${theme.fontUi}`;
  ctx.fillText('TEMPO', left, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = theme.muted;
  ctx.font = `600 16px ${theme.fontUi}`;
  ctx.fillText(`target ${Math.round(f.bpm)} BPM`, left + innerW, y + 3);
  y += 32;

  ctx.textAlign = 'left';
  if (fit) {
    const pct = fit.deviationPct;
    ctx.fillStyle = colorOf(pct);
    ctx.font = `700 52px ${theme.fontDisplay}`;
    ctx.fillText(`${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)} %`, left, y);
    y += 60;
    ctx.fillStyle = theme.text;
    ctx.font = `600 18px ${theme.fontUi}`;
    const word = Math.abs(pct) < TEMPO_STEADY_PCT ? 'steady' : pct > 0 ? 'rushing' : 'dragging';
    ctx.fillText(`≈ ${(f.bpm * (1 + pct / 100)).toFixed(1)} BPM · ${word}`, left, y);
  } else {
    ctx.fillStyle = theme.muted;
    ctx.font = `700 52px ${theme.fontDisplay}`;
    ctx.fillText('–', left, y);
    y += 60;
    ctx.font = `600 18px ${theme.fontUi}`;
    ctx.fillText('Measuring…', left, y);
  }
  y += 34;

  // Graph: bands for steady and close, the target line in the middle, the running deviation over time.
  const graphH = box.y + box.h - pad - 30 - y;
  const midY = y + graphH / 2;
  const yOfPct = (pct: number) => midY - (Math.max(-TEMPO_GRAPH_PCT, Math.min(TEMPO_GRAPH_PCT, pct)) / TEMPO_GRAPH_PCT) * (graphH / 2);
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = theme.good;
  ctx.fillRect(left, yOfPct(TEMPO_CLOSE_PCT), innerW, yOfPct(-TEMPO_CLOSE_PCT) - yOfPct(TEMPO_CLOSE_PCT));
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = theme.perfect;
  ctx.fillRect(left, yOfPct(TEMPO_STEADY_PCT), innerW, yOfPct(-TEMPO_STEADY_PCT) - yOfPct(TEMPO_STEADY_PCT));
  ctx.globalAlpha = 1;
  ctx.strokeStyle = theme.laneBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, y + 0.5, innerW - 1, graphH - 1);
  ctx.strokeStyle = theme.perfect;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, Math.round(midY));
  ctx.lineTo(left + innerW, Math.round(midY));
  ctx.stroke();
  ctx.fillStyle = theme.text;
  ctx.font = `700 13px ${theme.fontUi}`;
  ctx.textBaseline = 'top';
  ctx.fillText('▲ FASTER', left + 6, y + 6);
  ctx.textBaseline = 'bottom';
  ctx.fillText('▼ SLOWER', left + 6, y + graphH - 6);
  ctx.fillStyle = theme.muted;
  ctx.font = `600 12px ${theme.fontUi}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const pct of [TEMPO_CLOSE_PCT, -TEMPO_CLOSE_PCT]) ctx.fillText(`${pct > 0 ? '+' : '−'}${Math.abs(pct)} %`, left + innerW - 6, yOfPct(pct));
  ctx.textAlign = 'left';

  const spanSec = (TEMPO_GRAPH_BEATS * 60) / f.bpm;
  const xOf = (t: number) => left + innerW * (1 - (f.now - t) / spanSec);
  const samples = track.curve.filter((s) => f.now - s.time <= spanSec);
  if (samples.length > 1) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, y, innerW, graphH);
    ctx.clip();
    ctx.strokeStyle = theme.hitLine;
    ctx.shadowColor = theme.hitLine;
    ctx.shadowBlur = theme.glow;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    samples.forEach((s, i) => (i === 0 ? ctx.moveTo(xOf(s.time), yOfPct(s.deviationPct)) : ctx.lineTo(xOf(s.time), yOfPct(s.deviationPct))));
    ctx.stroke();
    const lastSample = samples[samples.length - 1];
    ctx.shadowBlur = 0;
    ctx.fillStyle = colorOf(lastSample.deviationPct);
    ctx.beginPath();
    ctx.arc(xOf(lastSample.time), yOfPct(lastSample.deviationPct), 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = theme.text;
  ctx.font = `600 16px ${theme.fontUi}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  if (fit) {
    const ms = Math.round(fit.offsetMs);
    ctx.fillText(`Offset ${ms > 0 ? '+' : ms < 0 ? '−' : ''}${Math.abs(ms)} ms · Spread ±${Math.round(fit.jitterMs)} ms`, left, box.y + box.h - pad);
  }
  ctx.restore();
}

/**
 * A line across the lanes where the next pattern starts. Part starts of a composed song are bold
 * and named, repeats and plain pattern cycles are thin.
 */
function drawPatternMarkers(
  ctx: CanvasRenderingContext2D,
  f: RenderFrame,
  lanes: Lanes,
  hitY: number,
  yOf: (t: number) => number,
  theme: GameTheme,
): void {
  if (!f.patternMarkers || f.countIn) return;
  for (const m of f.patternMarkers) {
    const y = yOf(m.time);
    if (y > hitY + 40 || y < -LANE_ENTRY_PX) continue;
    ctx.save();
    ctx.globalAlpha = m.partStart ? 0.9 : 0.45;
    ctx.strokeStyle = m.partStart ? theme.text : theme.muted;
    ctx.lineWidth = m.partStart ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(lanes.x('L', y), y);
    ctx.lineTo(lanes.x('R', y) + lanes.w(y), y);
    ctx.stroke();
    if (m.label) {
      ctx.fillStyle = m.partStart ? theme.text : theme.muted;
      ctx.font = `${m.partStart ? 700 : 600} ${m.partStart ? 15 : 12}px ${theme.fontUi}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(m.partStart ? `▶ ${m.label}` : m.label, lanes.x('L', y) + 8, y - 5);
    }
    ctx.restore();
  }
}

/**
 * Solo bars: the lanes are tinted over the whole bar and "SOLO" moves down with it, so the player
 * sees the bar to play freely coming and knows nothing is judged there.
 */
function drawSoloSpans(
  ctx: CanvasRenderingContext2D,
  f: RenderFrame,
  lanes: Lanes,
  bottom: number,
  yOf: (t: number) => number,
  theme: GameTheme,
): void {
  if (f.countIn) return;
  for (const s of f.soloSpans ?? []) {
    const y0 = Math.max(-LANE_ENTRY_PX, yOf(s.end));
    const y1 = Math.min(bottom, yOf(s.start));
    if (y1 <= y0) continue;
    ctx.save();
    ctx.globalAlpha = SOLO_ALPHA;
    ctx.fillStyle = theme.accentRing;
    for (const hand of ['L', 'R'] as const) {
      lanePath(ctx, lanes, hand, y0, y1);
      ctx.fill();
    }
    // The label sits in the middle of the visible part of the bar, across both lanes.
    const y = Math.max(y0 + 40, Math.min(y1 - 40, (y0 + y1) / 2));
    const left = lanes.x('L', y);
    const right = lanes.x('R', y) + lanes.w(y);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = theme.text;
    ctx.shadowColor = theme.accentRing;
    ctx.shadowBlur = theme.glow;
    ctx.font = `700 ${Math.round(Math.min(64, (right - left) / 4))}px ${theme.fontDisplay}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SOLO', (left + right) / 2, y);
    ctx.restore();
  }
}

/**
 * A faint tint on the lanes before a pattern change. It sits on the timeline like the notes: it
 * slides in from the top, moves down with them past the hit line and ends on the change line.
 */
function drawPatternWarnings(
  ctx: CanvasRenderingContext2D,
  f: RenderFrame,
  lanes: Lanes,
  bottom: number,
  yOf: (t: number) => number,
  theme: GameTheme,
): void {
  for (const w of f.patternWarnings ?? []) drawPatternWarning(ctx, w, lanes, bottom, yOf, theme);
}

function drawPatternWarning(
  ctx: CanvasRenderingContext2D,
  warning: PatternWarning,
  lanes: Lanes,
  bottom: number,
  yOf: (t: number) => number,
  theme: GameTheme,
): void {
  // The change line is the far (upper) end of the zone, its start the near (lower) end.
  const yEnd = yOf(warning.end);
  const y0 = Math.max(-LANE_ENTRY_PX, yEnd);
  const yStart = yOf(warning.start);
  const y1 = Math.min(bottom, yStart);
  if (y1 <= y0) return;
  const color = warning.slower ? theme.miss : theme.hitLine;

  ctx.save();
  // Fades in from its start to the change line; spanning the whole zone, the fade moves with it.
  const tint = ctx.createLinearGradient(0, yStart, 0, yEnd);
  tint.addColorStop(0, 'transparent');
  tint.addColorStop(0.5, color);
  tint.addColorStop(1, color);
  ctx.globalAlpha = WARNING_ALPHA;
  ctx.fillStyle = tint;
  for (const hand of ['L', 'R'] as const) {
    lanePath(ctx, lanes, hand, y0, y1);
    ctx.fill();
  }
  // Soft edge on the change line.
  if (yEnd <= bottom && yEnd >= -LANE_ENTRY_PX) {
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = theme.glow;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(lanes.x('L', yEnd), yEnd);
    ctx.lineTo(lanes.x('R', yEnd) + lanes.w(yEnd), yEnd);
    ctx.stroke();
  }
  ctx.restore();
}

/** Dashed line across the lanes where the tempo changes, so the change can be seen coming. */
function drawTempoMarkers(
  ctx: CanvasRenderingContext2D,
  f: RenderFrame,
  lanes: Lanes,
  hitY: number,
  yOf: (t: number) => number,
  theme: GameTheme,
): void {
  const notes = f.visibleNotes;
  for (let i = 1; i < notes.length; i++) {
    const n = notes[i];
    if (n.bpm === notes[i - 1].bpm) continue;
    const t = f.timeline ? f.timeline.barStartTime(n.bar) : n.time;
    const y = yOf(t);
    if (y > hitY || y < -LANE_ENTRY_PX) continue;
    ctx.save();
    ctx.strokeStyle = theme.hitLine;
    ctx.shadowColor = theme.hitLine;
    ctx.shadowBlur = theme.glow;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    const right = lanes.x('R', y) + lanes.w(y);
    ctx.moveTo(lanes.x('L', y) - 14, y);
    ctx.lineTo(right + 14, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    ctx.fillStyle = theme.hitLine;
    ctx.font = `700 16px ${theme.fontUi}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${n.bpm > notes[i - 1].bpm ? '▲' : '▼'} ${Math.round(n.bpm)} BPM`, right + METER_GAP + METER_W + 30, y);
    ctx.restore();
  }
}

/** Big centered "Tempo up" / "Tempo down" banner that pops in and fades out after the BPM changes. */
function drawTempoBanner(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bpm: number,
  delta: number,
  age: number,
  theme: GameTheme,
): void {
  const fade = Math.min(1, (TEMPO_FLASH_SEC - age) / 0.6);
  const pop = 1 + 0.3 * Math.max(0, 1 - age / 0.25);
  ctx.save();
  ctx.globalAlpha = Math.max(0, fade);
  ctx.translate(w / 2, h * 0.32);
  ctx.scale(pop, pop);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.hitLine;
  ctx.shadowColor = theme.hitLine;
  ctx.shadowBlur = Math.max(theme.glow, 16);
  ctx.font = `700 28px ${theme.fontUi}`;
  ctx.fillText(`${delta > 0 ? 'TEMPO UP' : 'TEMPO DOWN'}  ${deltaText(delta).slice(2)}`, 0, -40);
  ctx.font = `700 72px ${theme.fontDisplay}`;
  ctx.fillText(`${bpm} BPM`, 0, 20);
  ctx.restore();
}

/** "NEW HIGHSCORE" above the lanes (above the announcements): it pops in, glows and fades out. */
function drawHighscoreFlash(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  flash: HighscoreFlash,
  now: number,
  theme: GameTheme,
): void {
  const age = now - flash.at;
  if (age < 0 || age >= HIGHSCORE_FLASH_SEC) return;
  const fade = Math.min(1, (HIGHSCORE_FLASH_SEC - age) / 0.8);
  const pop = 1 + 0.35 * Math.max(0, 1 - age / 0.3);
  // Glow pulses a few times, then settles.
  const glow = 0.6 + 0.4 * Math.cos(age * Math.PI * 4) * Math.max(0, 1 - age / 1.5);
  const lineH = 40;
  ctx.save();
  ctx.font = `700 34px ${theme.fontDisplay}`;
  const widest = Math.max(1, ...flash.lines.map((l) => ctx.measureText(l).width));
  ctx.globalAlpha = Math.max(0, fade);
  ctx.translate(w / 2, h * 0.14);
  const scale = pop * Math.min(1, (w - 48) / widest);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.perfect;
  ctx.shadowColor = theme.perfect;
  ctx.shadowBlur = Math.max(theme.glow, 18) * glow;
  ctx.font = `800 24px ${theme.fontUi}`;
  ctx.fillText('★ NEW HIGHSCORE ★', 0, -lineH * 0.9);
  ctx.font = `700 34px ${theme.fontDisplay}`;
  flash.lines.forEach((line, i) => ctx.fillText(line, 0, i * lineH));
  ctx.restore();
}

const deltaText = (delta: number) => (delta > 0 ? `▲ +${delta}` : `▼ −${-delta}`);

/** Headline and text of an announcement, e.g. "LEVEL UP" and "Single Paradiddle · 120 → 125 BPM". */
function announcementText(c: PlannedChange, challenge: boolean): { head: string; text: string } {
  const down = c.toBpm < c.fromBpm;
  const tempo = c.toBpm !== c.fromBpm ? `${Math.round(c.fromBpm)} → ${Math.round(c.toBpm)} BPM` : null;
  const head = challenge ? (down ? 'TEMPO DOWN' : 'LEVEL UP') : c.pattern ? 'NEXT' : down ? 'TEMPO DOWN' : 'TEMPO UP';
  return { head, text: [c.pattern, tempo].filter(Boolean).join(' · ') };
}

/**
 * The coming change, above the lanes: small, faint and blinking slowly at first, then bigger, more
 * opaque and blinking faster until it is at full size exactly on the change. It blinks on the beat
 * (quarters, then 8ths, in the last beat 16ths), so every pulse lands on a beat and the last one on
 * the change. A pattern change fades out afterwards; a tempo change hands over to the tempo banner.
 */
function drawAnnouncement(ctx: CanvasRenderingContext2D, w: number, h: number, f: RenderFrame, theme: GameTheme): void {
  const a = f.announcement;
  if (!a) return;
  const { change, start, beatSec } = a;
  const after = f.now - change.time;
  const tempoChange = change.toBpm !== change.fromBpm;
  if (after > 0 && (tempoChange || after > ANNOUNCE_FADE_SEC)) return;

  const progress = Math.min(1, Math.max(0, (f.now - start) / Math.max(1e-3, change.time - start)));
  const beatsLeft = Math.max(0, -after / beatSec);
  const perBeat = beatsLeft > 4 ? 1 : beatsLeft > 1 ? 2 : 4;
  const blink = after > 0 ? 1 : (0.5 + 0.5 * Math.cos(2 * Math.PI * beatsLeft * perBeat)) ** 2;
  const fade = after > 0 ? 1 - after / ANNOUNCE_FADE_SEC : 1;
  const ease = progress ** 1.5;
  const { head, text } = announcementText(change, !!f.challenge);
  const color = change.toBpm < change.fromBpm ? theme.miss : theme.hitLine;

  ctx.save();
  ctx.globalAlpha = Math.max(0, (0.25 + 0.75 * ease) * (0.3 + 0.7 * blink) * fade);
  ctx.translate(w / 2, h * 0.32);
  const size = ANNOUNCE_MIN_PX + (ANNOUNCE_MAX_PX - ANNOUNCE_MIN_PX) * ease;
  ctx.font = `700 ${size}px ${theme.fontDisplay}`;
  // Long pattern names shrink to fit the screen.
  const fit = Math.min(1, (w - 48) / Math.max(1, ctx.measureText(text).width));
  const scale = fit * (1 + (0.15 * Math.max(0, after)) / ANNOUNCE_FADE_SEC);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = Math.max(theme.glow, 12) * ease * blink;
  ctx.fillText(text, 0, size * 0.35);
  ctx.font = `700 ${Math.max(12, size * 0.45)}px ${theme.fontUi}`;
  ctx.fillText(head, 0, -size * 0.6);
  ctx.restore();
}

/** Lanes light up and the pad at the hit line pops on every stroke, matched to a note or not. */
function drawStrokeFlashes(
  ctx: CanvasRenderingContext2D,
  f: RenderFrame,
  lanes: Lanes,
  hitY: number,
  theme: GameTheme,
): void {
  for (const st of f.strokes ?? []) {
    const age = f.now - st.receivedAt;
    if (age < 0 || age >= STROKE_FLASH_SEC) continue;
    const k = 1 - age / STROKE_FLASH_SEC;
    // A stroke without a hand (MIDI pads not assigned) lights both lanes.
    for (const hand of st.hand ? [st.hand] : (['L', 'R'] as const)) {
      const x = lanes.x(hand, hitY);
      const flash = ctx.createLinearGradient(0, hitY - 240, 0, hitY);
      flash.addColorStop(0, 'transparent');
      flash.addColorStop(1, theme[hand]);
      ctx.globalAlpha = 0.55 * k;
      ctx.fillStyle = flash;
      lanePath(ctx, lanes, hand, hitY - 240, hitY);
      ctx.fill();

      const padW = lanes.hitW - 8 + 14 * (1 - k);
      const padH = 8 + 14 * k;
      ctx.globalAlpha = k;
      ctx.fillStyle = theme[hand];
      ctx.shadowColor = theme[hand];
      ctx.shadowBlur = theme.glow * 1.5;
      roundRect(ctx, x + (lanes.hitW - padW) / 2, hitY - padH / 2, padW, padH, padH / 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * Folds new judgements into the meter and feedback text of the note's hand: a note played with the other hand counts
 * against the hand that should have played it, without its offset (that is the other hand's timing).
 */
function updateMeters(meters: Meters, f: RenderFrame): void {
  for (const j of f.recent) {
    if (meters.seen.has(j.noteIndex)) continue;
    if (meters.combo) meters.combo = updateCombo(meters.combo, j.grade);
    const note = f.visibleNotes.find((n) => n.index === j.noteIndex);
    const point = timingPoint(j, note);
    if (point) meters.tempo = updateTempoTrack(meters.tempo, point);
    const hand = note?.hand;
    if (!hand) continue;
    meters.feedback[hand] = { judgement: j, at: f.now };
    meters.hands[hand] = updateHandMeter(meters.hands[hand], j.grade, j.offsetMs, f.now);
  }
  meters.seen = new Set(f.recent.map((j) => j.noteIndex));
}

/**
 * Timing scale beside a lane, centered on the hit line: a late hand moves the marker up, an early
 * hand down (like the stroke marks, which land above or below the note). It follows the lane's
 * outer edge and perspective, so it is slanted and grows toward the bottom. Being on time makes
 * the marker big and green, and every perfect stroke lights the center up. Drifting away or
 * missing turns it smaller and redder, on purpose more muted than the green.
 */
function drawHandMeter(
  ctx: CanvasRenderingContext2D,
  m: HandMeter,
  windows: TimingWindows,
  now: number,
  lanes: Lanes,
  centerY: number,
  halfH: number,
  hand: Hand,
  theme: GameTheme,
): void {
  const yOfOffset = (ms: number) => centerY - (Math.max(-windows.missMs, Math.min(windows.missMs, ms)) / windows.missMs) * halfH;
  // Left and right edge of the scale at height y, `inset` px narrower on each side (scaled like the lane).
  const dir = hand === 'L' ? -1 : 1;
  const span = (y: number, inset = 0) => {
    const s = lanes.scale(y);
    const edge = hand === 'L' ? lanes.x('L', y) : lanes.x('R', y) + lanes.w(y);
    const inner = edge + dir * (METER_GAP + inset) * s;
    const outer = edge + dir * (METER_GAP + METER_W - inset) * s;
    return { left: Math.min(inner, outer), right: Math.max(inner, outer), cx: (inner + outer) / 2, s };
  };
  const quad = (y0: number, y1: number, inset: number, r = 0) => {
    const a = span(y0, inset);
    const b = span(y1, inset);
    ctx.beginPath();
    ctx.moveTo((a.left + a.right) / 2, y0);
    ctx.arcTo(a.right, y0, b.right, y1, r);
    ctx.arcTo(b.right, y1, b.left, y1, r);
    ctx.arcTo(b.left, y1, a.left, y0, r);
    ctx.arcTo(a.left, y0, a.right, y0, r);
    ctx.closePath();
  };
  const top = centerY - halfH;
  const bottom = centerY + halfH;
  const center = span(centerY);
  const active = m.last !== null;
  const score = active ? handMeterScore(m, windows) : 1;

  ctx.save();
  // Scale with the good and perfect windows.
  ctx.fillStyle = theme.lane;
  quad(top, bottom, 0, (METER_W / 2) * span(top).s);
  ctx.fill();
  ctx.strokeStyle = theme.laneBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = theme.good;
  quad(yOfOffset(windows.goodMs), yOfOffset(-windows.goodMs), 2);
  ctx.fill();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = theme.perfect;
  quad(yOfOffset(windows.perfectMs), yOfOffset(-windows.perfectMs), 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Center line: on time.
  ctx.strokeStyle = theme.perfect;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(center.left - 6, centerY);
  ctx.lineTo(center.right + 6, centerY);
  ctx.stroke();

  // Perfect flash: the center glows green right after a perfect stroke.
  const perfectAge = m.last?.grade === 'perfect' ? now - m.last.at : Infinity;
  if (perfectAge >= 0 && perfectAge < METER_PERFECT_FLASH_SEC) {
    const k = 1 - perfectAge / METER_PERFECT_FLASH_SEC;
    const r = (24 + 24 * k) * center.s;
    const glow = ctx.createRadialGradient(center.cx, centerY, 0, center.cx, centerY, r * 2);
    glow.addColorStop(0, theme.perfect);
    glow.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.6 * k;
    ctx.fillStyle = glow;
    ctx.fillRect(center.cx - r * 2, centerY - r * 2, r * 4, r * 4);
    ctx.globalAlpha = 1;
  }

  // Tick at the raw offset of the latest stroke, in its grade color; the marker is smoothed.
  if (m.last && m.last.offsetMs !== null) {
    const ty = yOfOffset(m.last.offsetMs);
    const tick = span(ty);
    ctx.globalAlpha = 0.45 + 0.55 * Math.max(0, 1 - (now - m.last.at) / METER_TICK_SEC);
    ctx.strokeStyle = theme[m.last.grade];
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tick.left - 4, ty);
    ctx.lineTo(tick.right + 4, ty);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Marker: size and color follow the score; red stays muted.
  const pop = perfectAge < METER_PERFECT_FLASH_SEC ? 1 + 0.35 * (1 - perfectAge / METER_PERFECT_FLASH_SEC) : 1;
  const my = yOfOffset(m.offsetMs);
  const marker = span(my);
  const r = (7 + 12 * score) * pop * marker.s;
  ctx.globalAlpha = active ? 1 : 0.35;
  ctx.fillStyle = theme.miss;
  ctx.globalAlpha *= 0.3 + 0.4 * (1 - score);
  ctx.beginPath();
  ctx.arc(marker.cx, my, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = (active ? 1 : 0.35) * score;
  ctx.fillStyle = theme.perfect;
  ctx.shadowColor = theme.perfect;
  ctx.shadowBlur = Math.max(theme.glow, 8) * score * pop;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;

  // Labels: which end is late/early, and the current offset above the scale.
  ctx.fillStyle = theme.muted;
  ctx.font = `600 12px ${theme.fontUi}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('LATE', span(top).cx, top - 4);
  ctx.textBaseline = 'top';
  ctx.fillText('EARLY', span(bottom).cx, bottom + 4);
  if (active) {
    const ms = Math.round(m.offsetMs);
    ctx.fillStyle = theme[hand];
    ctx.font = `700 16px ${theme.fontUi}`;
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${hand} ${ms > 0 ? '+' : ''}${ms} ms`, span(top).cx, top - 22);
  }
  ctx.restore();
}

/** A line where each stroke landed on the timeline, colored by its grade; it scrolls with the notes. */
function drawStrokeMarks(
  ctx: CanvasRenderingContext2D,
  f: RenderFrame,
  lanes: Lanes,
  yOf: (t: number) => number,
  theme: GameTheme,
): void {
  for (const st of f.strokes ?? []) {
    const age = f.now - st.receivedAt;
    if (age < 0 || age >= STROKE_MARK_SEC) continue;
    const color = st.grade ? theme[st.grade] : theme.muted;
    const y = yOf(st.time);
    ctx.globalAlpha = 1 - age / STROKE_MARK_SEC;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const hand of st.hand ? [st.hand] : (['L', 'R'] as const)) {
      ctx.moveTo(lanes.x(hand, y) + 4, y);
      ctx.lineTo(lanes.x(hand, y) + lanes.w(y) - 4, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * Bar-by-bar overview of the run: one row per bar with a track per hand. The current bar is drawn
 * enlarged with a playhead; played notes take their grade color (a replayed bar its last play),
 * upcoming notes the hand color. Long runs scroll so the current bar stays near the top third.
 * Returns where the rows went, so a click can jump to a bar.
 */
function drawMinimap(
  ctx: CanvasRenderingContext2D,
  f: RenderFrame,
  tl: Timeline,
  box: { x: number; y: number; w: number; h: number },
  hoverBar: number | null,
  theme: GameTheme,
): MinimapLayout | null {
  const labelW = 32;
  const trackX = box.x + labelW;
  const trackW = box.w - labelW;
  const rowH = (trackH: number) => trackH * 2 + 2 + 12;
  const smallH = rowH(MINIMAP_TRACK_H);
  const bigH = rowH(MINIMAP_CURRENT_TRACK_H) + 8;
  const headerH = 28;
  const legendH = 44;
  const avail = box.h - headerH - legendH;
  if (avail < bigH + smallH) return null;
  const rows = 1 + Math.floor((avail - bigH) / smallH);

  const total = tl.totalBars;
  const cur = Math.max(0, Math.min(f.position?.bar ?? 0, tl.generatedBars - 1));
  const frac = f.position?.frac ?? 0;
  let start = 0;
  if (total === null || total > rows) {
    start = Math.max(0, cur - Math.floor(rows * MINIMAP_CURRENT_ROW));
    if (total !== null) start = Math.min(start, total - rows);
  }
  const end = Math.min(start + rows, tl.generatedBars);

  // Header: label, progress and the hint for jumping.
  ctx.fillStyle = theme.muted;
  ctx.font = `600 13px ${theme.fontUi}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('TIMELINE', box.x, box.y);
  ctx.textAlign = 'right';
  ctx.fillText(total !== null ? `Bar ${cur + 1} / ${total}` : `Bar ${cur + 1}`, box.x + box.w, box.y);
  if (total !== null) {
    ctx.fillStyle = theme.lane;
    ctx.fillRect(box.x, box.y + 18, box.w, 4);
    ctx.fillStyle = theme.hitLine;
    ctx.fillRect(box.x, box.y + 18, box.w * Math.min(1, (cur + frac) / total), 4);
  }

  const layout: MinimapLayout = { x: box.x - 6, w: box.w + 12, rows: [] };
  const partRows: Array<{ bar: number; y: number; ty: number; trackH: number }> = [];
  let y = box.y + headerH;
  for (let bar = start; bar < end; bar++) {
    const isCur = bar === cur;
    const trackH = isCur ? MINIMAP_CURRENT_TRACK_H : MINIMAP_TRACK_H;
    const h = isCur ? bigH : smallH;
    const ty = y + (isCur ? 8 : 4);
    layout.rows.push({ bar, y, h });
    partRows.push({ bar, y, ty, trackH });
    drawMinimapRow(ctx, tl, bar, { trackX, trackW, y: ty, trackH }, isCur, isCur ? frac : null, bar === hoverBar, theme);
    // Row frame for the current bar and the hovered one.
    if (isCur || bar === hoverBar) {
      ctx.strokeStyle = isCur ? theme.hitLine : theme.laneBorder;
      ctx.lineWidth = isCur ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(box.x - 6 + 0.5, y + 0.5, box.w + 12 - 1, h - 4, 6);
      ctx.stroke();
    }
    y += h;
  }
  // On top of the rows, so the labels are not covered by the next row.
  for (const r of partRows) drawMinimapPartStarts(ctx, tl.partStarts(r.bar), { trackX, trackW, ...r }, theme);

  // Legend and hint
  const legendY = y + 10;
  ctx.font = `600 11px ${theme.fontUi}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let lx = box.x;
  const items: Array<[string, string[], number]> = [
    ['Perfect', [theme.perfect], 1],
    ['Good', [theme.good], 1],
    ['Miss', [theme.miss], 1],
    ['Upcoming', [theme.L, theme.R], 0.5],
  ];
  for (const [label, colors, alpha] of items) {
    ctx.globalAlpha = alpha;
    colors.forEach((color, k) => {
      ctx.fillStyle = color;
      ctx.fillRect(lx + (k * 8) / colors.length, legendY - 4, 8 / colors.length, 8);
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = theme.muted;
    ctx.fillText(label, lx + 12, legendY);
    lx += 12 + ctx.measureText(label).width + 14;
  }
  ctx.fillText('Click a bar to practice from there', box.x, legendY + 20);
  return layout;
}

/**
 * Where a new part or challenge stage starts, like the part markers on the lanes: a line across the
 * row (on its top edge at a bar start, through the tracks otherwise) with the part's name.
 */
function drawMinimapPartStarts(
  ctx: CanvasRenderingContext2D,
  starts: readonly PartStart[],
  r: { trackX: number; trackW: number; y: number; ty: number; trackH: number },
  theme: GameTheme,
): void {
  if (starts.length === 0) return;
  ctx.save();
  ctx.font = `700 10px ${theme.fontUi}`;
  ctx.textBaseline = 'middle';
  for (const s of starts) {
    ctx.strokeStyle = theme.text;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    let labelX: number;
    let labelY: number;
    if (s.frac < 1e-6) {
      const ly = Math.round(r.y) + 1;
      ctx.moveTo(r.trackX - 32, ly);
      ctx.lineTo(r.trackX + r.trackW, ly);
      labelX = r.trackX + r.trackW;
      labelY = ly;
    } else {
      const x = Math.round(r.trackX + s.frac * r.trackW);
      ctx.moveTo(x, r.ty - 3);
      ctx.lineTo(x, r.ty + r.trackH * 2 + 5);
      labelX = Math.min(r.trackX + r.trackW, x + ctx.measureText(`▶ ${s.label}`).width + 10);
      labelY = r.ty - 3;
    }
    ctx.stroke();
    // Name in a pill at the end of the line, right-aligned.
    const text = `▶ ${s.label}`;
    const w = Math.min(r.trackW, ctx.measureText(text).width + 10);
    ctx.globalAlpha = 1;
    ctx.fillStyle = theme.text;
    ctx.beginPath();
    ctx.roundRect(labelX - w, labelY - 7, w, 14, 7);
    ctx.fill();
    ctx.fillStyle = theme.bgTop;
    ctx.textAlign = 'left';
    ctx.fillText(text, labelX - w + 5, labelY + 0.5, w - 10);
  }
  ctx.restore();
}

/** One minimap row: bar number, a track per hand with the bar's notes and, for the current bar, the playhead. */
function drawMinimapRow(
  ctx: CanvasRenderingContext2D,
  tl: Timeline,
  bar: number,
  r: { trackX: number; trackW: number; y: number; trackH: number },
  isCur: boolean,
  frac: number | null,
  hover: boolean,
  theme: GameTheme,
): void {
  const { trackX, trackW, y, trackH } = r;
  if (isCur || hover) {
    ctx.fillStyle = theme.horizon;
    ctx.fillRect(trackX - 32, y - (isCur ? 8 : 4), trackW + 38, trackH * 2 + (isCur ? 16 : 8));
  }
  ctx.fillStyle = theme.lane;
  ctx.fillRect(trackX, y, trackW, trackH);
  ctx.fillRect(trackX, y + trackH + 2, trackW, trackH);
  ctx.strokeStyle = theme.laneBorder;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  for (let b = 1; b < tl.beatsPerBar; b++) {
    const x = Math.round(trackX + (b / tl.beatsPerBar) * trackW) + 0.5;
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + trackH * 2 + 2);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = isCur ? theme.text : theme.muted;
  ctx.font = `${isCur ? 700 : 600} ${isCur ? 16 : 11}px ${theme.fontUi}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(bar + 1), trackX - 8, y + trackH + 1);

  const bs = tl.barStartTime(bar);
  const barSec = tl.barStartTime(bar + 1) - bs;
  const maxW = isCur ? 18 : 10;
  const noteW = Math.max(2, Math.min(maxW, trackW / (tl.beatsPerBar * 4) - 2));
  for (let i = firstNoteOfBar(tl.notes, bar); i < tl.notes.length && tl.notes[i].bar === bar; i++) {
    const n = tl.notes[i];
    const x = trackX + ((n.time - bs) / barSec) * trackW;
    const ny = y + (n.hand === 'L' ? 0 : trackH + 2);
    const j = tl.judged.get(i);
    ctx.globalAlpha = j ? 1 : isCur ? 0.75 : 0.5;
    ctx.fillStyle = j ? theme[j.grade] : theme[n.hand];
    const nh = n.accent ? trackH : trackH - Math.max(3, trackH * 0.3);
    if (isCur) {
      ctx.beginPath();
      ctx.roundRect(x - noteW / 2, ny + (trackH - nh) / 2, noteW, nh, 3);
      ctx.fill();
    } else {
      ctx.fillRect(x - noteW / 2, ny + (trackH - nh) / 2, noteW, nh);
    }
  }
  ctx.globalAlpha = 1;

  if (frac !== null) {
    const x = trackX + frac * trackW;
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = theme.hitLine;
    ctx.fillRect(trackX, y, x - trackX, trackH * 2 + 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = theme.hitLine;
    ctx.shadowColor = theme.hitLine;
    ctx.shadowBlur = theme.glow;
    ctx.fillRect(x - 1.5, y - 6, 3, trackH * 2 + 14);
    ctx.restore();
  }
}

function drawNote(
  ctx: CanvasRenderingContext2D,
  note: ScheduledNote,
  judgement: Judgement | undefined,
  now: number,
  lanes: Lanes,
  yOf: (t: number) => number,
  theme: GameTheme,
  streakFx: number,
  pulse: number,
): void {
  let alpha = 1;
  let fill: string = note.accent ? (note.hand === 'L' ? theme.LAccent : theme.RAccent) : theme[note.hand];
  if (judgement) {
    fill = theme[judgement.grade];
    alpha = Math.max(0, 1 - Math.max(0, now - note.time) / FADE_SEC);
    if (alpha <= 0) return;
  }

  ctx.globalAlpha = alpha;
  ctx.shadowBlur = theme.glow;

  // Grace notes: small notes just before the main note.
  if (note.grace) {
    const count = note.grace.type === 'drag' ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const t = note.time - GRACE_OFFSET_SEC * (count - k);
      const gy = yOf(t);
      const gw = lanes.w(gy);
      const gh = 10 * lanes.scale(gy);
      ctx.fillStyle = theme[note.grace.hand];
      ctx.shadowColor = theme[note.grace.hand];
      roundRect(ctx, lanes.x(note.grace.hand, gy) + gw * 0.3, gy - gh / 2, gw * 0.4, gh, 4);
      ctx.fill();
    }
  }

  // Notes grow with the lane as they come closer.
  const y = yOf(note.time);
  const s = lanes.scale(y);
  const laneW = lanes.w(y);
  const noteH = (note.accent ? 28 : 20) * s;
  const noteW = laneW - (note.accent ? 12 : 28) * s;
  const x = lanes.x(note.hand, y) + (laneW - noteW) / 2;
  // Streak effects only on notes still to be played; judged ones fade out as usual.
  const fx = judgement ? 0 : streakFx;
  if (fx > 0.01) drawNoteTrail(ctx, note, now, lanes, yOf, fill, noteW / laneW, fx);
  ctx.fillStyle = fill;
  ctx.shadowColor = fill;
  if (fx > 0.01) ctx.shadowBlur = theme.glow + (10 + 14 * pulse) * fx * s;
  roundRect(ctx, x, y - noteH / 2, noteW, noteH, 6);
  ctx.fill();
  ctx.shadowBlur = 0;
  if (fx > 0.01) drawNoteShimmer(ctx, note, now, x, y - noteH / 2, noteW, noteH, fx);
  if (note.accent) {
    ctx.strokeStyle = theme.accentRing;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = theme.noteText;
  ctx.font = `700 ${Math.round((note.accent ? 18 : 14) * s)}px ${theme.fontUi}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(note.accent ? note.hand + '>' : note.hand, x + noteW / 2, y + 1);
  ctx.globalAlpha = 1;
}

/** Seconds of travel a note's trail covers at full streak strength. */
const NOTE_TRAIL_SEC = 0.28;
/** Sparks in a trail at full strength; they appear from half strength on. */
const NOTE_SPARKS = 5;
/** Seconds a shimmer takes to sweep across a note, and the pause until the next one. */
const SHIMMER_SEC = 0.5;
const SHIMMER_GAP_SEC = 0.7;

/**
 * Comet trail behind a falling note on a perfect streak: a tapering glow up the lane, growing with
 * the strength `fx`, and from half strength on a few sparks drifting down through it.
 */
function drawNoteTrail(
  ctx: CanvasRenderingContext2D,
  note: ScheduledNote,
  now: number,
  lanes: Lanes,
  yOf: (t: number) => number,
  color: string,
  widthRatio: number,
  fx: number,
): void {
  const trailSec = NOTE_TRAIL_SEC * (0.4 + 0.6 * fx);
  const y0 = yOf(note.time);
  const y1 = yOf(note.time + trailSec);
  if (y0 - y1 < 2) return;
  const half = (y: number, taper: number) => (lanes.w(y) * widthRatio * taper) / 2;
  const cx = (y: number) => lanes.x(note.hand, y) + lanes.w(y) / 2;
  ctx.save();
  const grad = ctx.createLinearGradient(0, y0, 0, y1);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'transparent');
  ctx.globalAlpha *= 0.55 * fx;
  ctx.fillStyle = grad;
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.moveTo(cx(y0) - half(y0, 1), y0);
  ctx.lineTo(cx(y0) + half(y0, 1), y0);
  ctx.lineTo(cx(y1) + half(y1, 0.3), y1);
  ctx.lineTo(cx(y1) - half(y1, 0.3), y1);
  ctx.closePath();
  ctx.fill();

  const sparks = Math.round(NOTE_SPARKS * Math.max(0, (fx - 0.5) / 0.5));
  ctx.fillStyle = '#fff';
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  for (let j = 0; j < sparks; j++) {
    // Fixed per note and spark, so the sparks need no state: each loops down the trail at its own pace.
    const seed = hash01(note.index * 31 + j * 7);
    const along = (now * (1.2 + seed) + seed * 5) % 1;
    const y = y1 + (y0 - y1) * along;
    const x = cx(y) + (hash01(note.index * 17 + j * 13) - 0.5) * 2 * half(y, 1 - 0.7 * (1 - along));
    ctx.globalAlpha = 0.9 * fx * along;
    ctx.beginPath();
    ctx.arc(x, y, (1 + 1.5 * seed) * lanes.scale(y), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** A bright band sweeping across a note now and then on a perfect streak, as strong as `fx`. */
function drawNoteShimmer(
  ctx: CanvasRenderingContext2D,
  note: ScheduledNote,
  now: number,
  x: number,
  y: number,
  w: number,
  h: number,
  fx: number,
): void {
  // Offset per note, so the notes do not all flash at once.
  const t = (now + hash01(note.index) * (SHIMMER_SEC + SHIMMER_GAP_SEC)) % (SHIMMER_SEC + SHIMMER_GAP_SEC);
  if (t > SHIMMER_SEC) return;
  const bandX = x - w * 0.3 + (w * 1.6 * t) / SHIMMER_SEC;
  ctx.save();
  roundRect(ctx, x, y, w, h, 6);
  ctx.clip();
  const grad = ctx.createLinearGradient(bandX - w * 0.2, 0, bandX + w * 0.2, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha *= fx;
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/** Deterministic pseudo-random number 0..1 for an integer. */
function hash01(n: number): number {
  const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function feedbackText(j: Judgement): string {
  if (j.offsetMs === null) return GRADE_LABEL[j.grade];
  const ms = Math.round(j.offsetMs);
  return `${GRADE_LABEL[j.grade]} ${ms > 0 ? '+' : ''}${ms} ms`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
