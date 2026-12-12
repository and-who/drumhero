import type { PatternPreview } from './patternPreview';

interface Props {
  preview: PatternPreview;
  bpm: number;
  disabled?: boolean;
  onError: (message: string) => void;
}

/** Play/pause toggle for the pattern preview. */
export function PreviewButton({ preview, bpm, disabled, onError }: Props) {
  const { playing } = preview;
  return (
    <button
      className={playing ? 'preview-button active' : 'preview-button'}
      aria-pressed={playing}
      disabled={disabled && !playing}
      title={playing ? 'Pause the preview' : `Listen to the pattern at ${bpm} BPM`}
      onClick={() => preview.toggle().catch((err: unknown) => onError(String(err)))}
    >
      <span className="preview-icon" aria-hidden="true">
        {playing ? (
          <svg viewBox="0 0 16 16" width="14" height="14">
            <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" width="14" height="14">
            <path d="M4 2v12l10-6z" fill="currentColor" />
          </svg>
        )}
      </span>
      {playing ? 'Pause' : 'Play'}
    </button>
  );
}
