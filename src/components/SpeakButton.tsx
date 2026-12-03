import { useState } from 'react';
import { speak, stopSpeaking, isSpeechAvailable } from '@/lib/speak';

interface SpeakButtonProps {
  /** The text to read out. Should be the same words the user sees. */
  text: string;
  label?: string;
}

/**
 * Reads a summary aloud.
 *
 * This is not a nice-to-have. A meaningful share of the target users read very
 * little, and consent that was never read is not informed consent. Any screen
 * that asks the user to commit must offer this.
 */
export default function SpeakButton({ text, label = 'Escuchar' }: SpeakButtonProps) {
  const [speaking, setSpeaking] = useState(false);

  if (!isSpeechAvailable()) return null;

  const toggle = async () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      await speak(text);
    } finally {
      setSpeaking(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={speaking}
      className="inline-flex min-h-tap items-center gap-2 rounded-xl2 bg-white px-4 py-3 text-lg font-medium text-brand ring-1 ring-inset ring-brand/30 active:bg-brand/5"
    >
      <span aria-hidden="true">{speaking ? '\u23F8' : '\u25B6'}</span>
      {speaking ? 'Detener' : label}
    </button>
  );
}