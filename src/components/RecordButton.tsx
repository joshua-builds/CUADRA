import { useState } from 'react';

interface RecordButtonProps {
  onStart: () => Promise<void> | void;
  onStop: () => Promise<void> | void;
  /** Seconds elapsed, owned by the caller so the timer survives re-renders. */
  elapsedSeconds: number;
  maxSeconds?: number;
}

const mmss = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Press-to-record control for the voice note.
 *
 * Audio, not video. Video costs the user data they pay for by the megabyte, it
 * fails without signal, and filming your own face is where people abandon the
 * flow. See .kiro/specs/consent-and-recording/.
 */
export default function RecordButton({
  onStart,
  onStop,
  elapsedSeconds,
  maxSeconds = 120,
}: RecordButtonProps) {
  const [recording, setRecording] = useState(false);
  const remaining = Math.max(0, maxSeconds - elapsedSeconds);

  const toggle = async () => {
    if (recording) {
      await onStop();
      setRecording(false);
    } else {
      await onStart();
      setRecording(true);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={recording}
        aria-label={recording ? 'Detener grabación' : 'Grabar nota de voz'}
        className={[
          'grid h-28 w-28 place-items-center rounded-full text-white',
          'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4',
          recording ? 'bg-danger' : 'bg-brand',
        ].join(' ')}
      >
        <span className="text-lg font-semibold">{recording ? 'Detener' : 'Grabar'}</span>
      </button>
      <p className="tabular-nums text-lg text-ink">{mmss(elapsedSeconds)}</p>
      <p className="text-base text-muted">
        {recording ? `Quedan ${mmss(remaining)}` : `Hasta ${mmss(maxSeconds)}`}
      </p>
    </div>
  );
}