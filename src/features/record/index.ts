/**
 * Turning dictation into structured terms.
 *
 * Owner: [J]. The model drafts, the user decides. A suggestion below the
 * confidence threshold is shown as an empty field rather than a guess, because a
 * confidently wrong amount is worse than a blank one.
 *
 * See .kiro/specs/ai-record/.
 */
import type { DraftTerms } from '@/shared/types';
import { REVIEW_THRESHOLD, type SuggestedTerms } from '@/lib/ai';

export { REVIEW_THRESHOLD };

export interface DictationResult {
  transcript: string;
  /** Null when the device has no speech recognition and the user typed instead. */
  audioBlob: Blob | null;
}

export async function transcribe(_audio: Blob): Promise<string> {
  throw new Error('Not implemented: .kiro/specs/ai-record/tasks.md');
}

/** Strips names, DNI numbers and phone numbers before anything leaves the device. */
export function redact(_transcript: string): string {
  throw new Error('Not implemented: .kiro/specs/ai-record/tasks.md');
}

export async function suggestTerms(_transcript: string): Promise<SuggestedTerms> {
  throw new Error('Not implemented: .kiro/specs/ai-record/tasks.md');
}

/** Keeps only suggestions at or above the threshold. The rest stay blank. */
export function applySuggestions(_suggested: SuggestedTerms, _current: DraftTerms): DraftTerms {
  throw new Error('Not implemented: .kiro/specs/ai-record/tasks.md');
}