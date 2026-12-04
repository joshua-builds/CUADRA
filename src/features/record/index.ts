/**
 * Turning dictation into structured terms.
 *
 * Owner: [R]. The model drafts, the user decides. A suggestion below the
 * confidence threshold is shown as an empty field rather than a guess, because a
 * confidently wrong amount is worse than a blank one.
 *
 * See .kiro/specs/motor-preguntas/.
 */
import type { DraftTerms } from '@/shared/types';
import { REVIEW_THRESHOLD, type SuggestedTerms } from '@/lib/ai';

import { redactText, type RedactOptions } from './redact';
import { applySuggestions as applySuggestionsImpl } from './suggestions';

export { REVIEW_THRESHOLD };

export interface DictationResult {
  transcript: string;
  /** Null when the device has no speech recognition and the user typed instead. */
  audioBlob: Blob | null;
}

export async function transcribe(_audio: Blob): Promise<string> {
  throw new Error('Not implemented: .kiro/specs/motor-preguntas/tasks.md');
}

/**
 * Strips DNI numbers and phone numbers before anything leaves the device. Pass
 * `knownNames` (the display names of both parties) to strip those too. Without
 * it, names are left in the text. Protects text only, not raw audio.
 */
export function redact(transcript: string, options: RedactOptions = {}): string {
  return redactText(transcript, options);
}

export async function suggestTerms(_transcript: string): Promise<SuggestedTerms> {
  throw new Error('Not implemented: .kiro/specs/motor-preguntas/tasks.md');
}

/** Keeps only suggestions at or above the threshold. The rest stay blank. */
export function applySuggestions(suggested: SuggestedTerms, current: DraftTerms): DraftTerms {
  return applySuggestionsImpl(suggested, current);
}