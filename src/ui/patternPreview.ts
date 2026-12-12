// Plays a pattern or song in a loop outside of runs (start screen, editors): strokes and click, no judging.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { IAudioEngine } from '../core/contracts';
import type { ClickGrid, Pattern } from '../core/model';
import { partAt, previewBeat, previewStartTime, previewStrokes, stepAt } from '../core/preview';
import { Sequencer } from '../core/sequencer';

/** How far ahead strokes and clicks are scheduled, and how often. */
const LOOKAHEAD_SEC = 0.2;
const TICK_MS = 25;

interface Running {
  seq: Sequencer;
  pattern: Pattern;
  bpm: number;
  timer: ReturnType<typeof setInterval>;
  raf: number;
}

/** Beat of the pattern that is audible now (output latency included); null before the first bar. */
function audibleBeat(audio: IAudioEngine, r: Running): number | null {
  return previewBeat(audio.now() - audio.outputLatency(), r.seq.firstBarTime, r.pattern, r.bpm);
}

export interface PatternPreview {
  playing: boolean;
  /** Grid step (sticking cell) sounding now; null while stopped. */
  step: number | null;
  /** Part of a composed song sounding now; null while stopped. */
  part: number | null;
  /** Play from where it was paused, or pause. Must be called from a user gesture. */
  toggle: () => Promise<void>;
}

/**
 * Loops `pattern` at `bpm` while playing. Edits of the pattern or the tempo carry on at the same
 * beat; a different pattern (other id) stops it and starts over. Stops on unmount.
 */
export function usePatternPreview(audio: IAudioEngine, pattern: Pattern | null, bpm: number, clickGrid: ClickGrid): PatternPreview {
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState<number | null>(null);
  const [part, setPart] = useState<number | null>(null);
  const running = useRef<Running | null>(null);
  /** Beat to continue from after a pause. */
  const resumeBeat = useRef(0);

  /** Stops the sound and remembers where it was. */
  const halt = useCallback(() => {
    const r = running.current;
    if (!r) return;
    resumeBeat.current = audibleBeat(audio, r) ?? resumeBeat.current;
    clearInterval(r.timer);
    cancelAnimationFrame(r.raf);
    running.current = null;
    audio.cancelScheduled();
  }, [audio]);

  const start = useCallback(
    (p: Pattern, fromBeat: number) => {
      const from = fromBeat % p.lengthBeats;
      const now = audio.now();
      const seq = new Sequencer({ pattern: p, bpm, startTime: previewStartTime(now, p, bpm, from), bars: null, clickGrid });
      // Everything before the start (count-in, beats before a resume) lies in the past and stays silent.
      const tick = () => {
        const until = audio.now() + LOOKAHEAD_SEC;
        for (const n of seq.notesUntil(until)) {
          if (n.time >= now) for (const s of previewStrokes(n)) audio.scheduleStroke(s);
        }
        for (const c of seq.clicksUntil(until)) if (!c.countIn && c.time >= now) audio.scheduleClick(c);
      };
      const r: Running = { seq, pattern: p, bpm, timer: setInterval(tick, TICK_MS), raf: 0 };
      const frame = () => {
        const beat = audibleBeat(audio, r);
        setStep(beat === null ? null : stepAt(p, beat));
        setPart(beat === null ? null : partAt(p, beat));
        r.raf = requestAnimationFrame(frame);
      };
      running.current = r;
      tick();
      r.raf = requestAnimationFrame(frame);
    },
    [audio, bpm, clickGrid],
  );

  const stop = useCallback(() => {
    halt();
    setPlaying(false);
    setStep(null);
    setPart(null);
  }, [halt]);

  // Another pattern starts over from its beginning.
  const id = pattern?.id ?? null;
  useEffect(() => {
    stop();
    resumeBeat.current = 0;
  }, [id, stop]);

  // Edits and tempo changes carry on at the beat that sounds now.
  const key = pattern ? JSON.stringify(pattern) : null;
  useEffect(() => {
    if (!running.current) return;
    halt();
    if (pattern) start(pattern, resumeBeat.current);
    else stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, bpm, clickGrid]);

  useEffect(() => stop, [stop]);

  const toggle = async () => {
    if (running.current) {
      stop();
      return;
    }
    if (!pattern) return;
    await audio.resume(); // user gesture
    start(pattern, resumeBeat.current);
    setPlaying(true);
  };

  return { playing, step, part, toggle };
}
