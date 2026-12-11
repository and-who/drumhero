// Imports an audio file (e.g. MP3) and turns it into a song level. The analysis lives in core/songAnalysis;
// this view decodes the file, holds the analysis options and shows the result. Nothing leaves the device.
import { useEffect, useMemo, useState } from 'react';
import type { Song } from '../core/model';
import {
  SONG_ID_PREFIX,
  analyzeEnvelope,
  mixDown,
  onsetEnvelope,
  songExcerpt,
  type OnsetEnvelope,
} from '../core/songAnalysis';
import type { AudioEngine } from '../platform/audio';
import { StickingPreview } from './StartView';

/** Analysis runs at about this sample rate: enough for drums, half the work of 44.1 kHz. */
const ANALYSIS_RATE = 22050;
const DEFAULT_SENSITIVITY = 0.5;
const PREVIEW_BARS = 2;

export interface SongSource {
  /** The encoded file, stored as-is so the song can be played again after a reload. */
  blob: Blob;
  fileName: string;
}

interface Props {
  audio: AudioEngine;
  /** Re-analyze an existing song (its audio is loaded by the caller). */
  existing?: { song: Song; source: SongSource };
  /** `buffer` is the decoded audio, handed on so the first run does not decode again. */
  onSave: (song: Song, source: SongSource, buffer: AudioBuffer, play: boolean) => Promise<void>;
  onCancel: () => void;
}

interface Decoded {
  source: SongSource;
  buffer: AudioBuffer;
  env: OnsetEnvelope;
}

function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

function formatDuration(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Lets React paint the busy state before the CPU-heavy part blocks the main thread. */
const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 30));

export function SongImportView({ audio, existing, onSave, onCancel }: Props) {
  const [decoded, setDecoded] = useState<Decoded | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(existing?.song.name ?? '');
  const [sensitivity, setSensitivity] = useState(existing?.song.analysis.sensitivity ?? DEFAULT_SENSITIVITY);
  const [bpmOverride, setBpmOverride] = useState<number | null>(existing?.song.analysis.bpmOverride ?? null);
  const [busy, setBusy] = useState(false);

  const load = async (source: SongSource) => {
    setError(null);
    setDecoded(null);
    try {
      setStatus('Decoding…');
      await nextFrame();
      const buffer = await audio.decode(await source.blob.arrayBuffer());
      setStatus('Analyzing…');
      await nextFrame();
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
      const factor = Math.max(1, Math.round(buffer.sampleRate / ANALYSIS_RATE));
      const env = onsetEnvelope(mixDown(channels, factor), buffer.sampleRate / factor);
      setDecoded({ source, buffer, env });
    } catch (err) {
      setError(`Could not read "${source.fileName}". Is it an audio file? (${String(err)})`);
    } finally {
      setStatus(null);
    }
  };

  useEffect(() => {
    if (existing) void load(existing.source);
    // Only the song the view was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const id = existing?.song.id ?? null;
  const analysis = useMemo(() => {
    if (!decoded) return null;
    return analyzeEnvelope(
      decoded.env,
      // Id and name are filled in on save, so typing the name does not re-run the analysis.
      { id: '', name: '' },
      { sensitivity, ...(bpmOverride !== null ? { bpm: bpmOverride } : {}) },
    );
  }, [decoded, sensitivity, bpmOverride]);

  const accents = analysis?.pattern.notes.filter((n) => n.accent).length ?? 0;

  const submit = async (play: boolean) => {
    if (!decoded || !analysis) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please give the song a name.');
      return;
    }
    if (analysis.pattern.notes.length === 0) {
      setError('No drum hits found. Try a higher sensitivity.');
      return;
    }
    const songId = id ?? `${SONG_ID_PREFIX}${crypto.randomUUID()}`;
    const song: Song = {
      formatVersion: 1,
      id: songId,
      name: trimmed,
      fileName: decoded.source.fileName,
      durationSec: decoded.buffer.duration,
      bpm: analysis.bpm,
      firstBeatSec: analysis.firstBeatSec,
      pattern: { ...analysis.pattern, id: songId, name: trimmed },
      analysis: { sensitivity, bpmOverride },
      createdAt: existing?.song.createdAt ?? new Date().toISOString(),
    };
    setBusy(true);
    setError(null);
    try {
      await onSave(song, decoded.source, decoded.buffer, play);
    } catch (err) {
      setError(`Could not save: ${String(err)}`);
      setBusy(false);
    }
  };

  return (
    <div className="panel panel-wide">
      <h1>{existing ? 'Adjust song' : 'Import song'}</h1>
      <p className="muted">
        Load an audio file (e.g. MP3). DrumHero detects the drum hits and the tempo and builds a level from them; the
        music plays along while you practice. Everything happens in your browser, the file never leaves your device.
      </p>

      {!existing && (
        <label className="field">
          <span>Audio file</span>
          <input
            type="file"
            accept="audio/*,.mp3"
            disabled={status !== null}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (!name.trim()) setName(baseName(file.name));
              void load({ blob: file, fileName: file.name });
            }}
          />
        </label>
      )}

      {status && <p className="muted">{status}</p>}

      {decoded && analysis && (
        <>
          <label className="field">
            <span>Name</span>
            <input className="grow" type="text" value={name} onChange={(e) => setName(e.target.value)} />
          </label>

          <table className="stats">
            <tbody>
              <tr>
                <td>File</td>
                <td>
                  {decoded.source.fileName} · {formatDuration(decoded.buffer.duration)}
                </td>
              </tr>
              <tr>
                <td>Tempo</td>
                <td>
                  {analysis.bpm.toFixed(1)} BPM {bpmOverride === null ? '(detected)' : '(adjusted)'}
                </td>
              </tr>
              <tr>
                <td>Level</td>
                <td>
                  {analysis.pattern.notes.length} notes · {accents} accents · {analysis.bars} bars
                </td>
              </tr>
            </tbody>
          </table>

          <div className="field">
            <span>Tempo</span>
            <span className="inline">
              <button onClick={() => setBpmOverride(analysis.bpm / 2)}>Half time</button>
              <button onClick={() => setBpmOverride(analysis.bpm * 2)}>Double time</button>
              <button disabled={bpmOverride === null} onClick={() => setBpmOverride(null)}>
                Auto
              </button>
            </span>
          </div>

          <label className="field">
            <span>Sensitivity</span>
            <span className="inline">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sensitivity}
                onChange={(e) => setSensitivity(Number(e.target.value))}
              />
              <span className="muted">{Math.round(sensitivity * 100)} %</span>
            </span>
          </label>
          <p className="muted small">
            Higher sensitivity finds quieter hits but also picks up other instruments. Hands cannot be heard in audio,
            so strokes alternate R/L and every phrase after a rest starts with R. Accents are taken from loud hits.
          </p>

          <p className="eyebrow">First {PREVIEW_BARS} bars</p>
          <StickingPreview pattern={songExcerpt(analysis.pattern, PREVIEW_BARS)} />
        </>
      )}

      {error && <p className="error">{error}</p>}

      <div className="buttons">
        <button className="primary" disabled={!analysis || busy} onClick={() => void submit(true)}>
          Save &amp; play
        </button>
        <button disabled={!analysis || busy} onClick={() => void submit(false)}>
          Save
        </button>
        <button disabled={busy} data-nav-back onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
