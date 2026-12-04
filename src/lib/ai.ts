/**
 * AI boundary.
 *
 * The model turns dictated speech into draft structured terms. It never decides
 * anything: the user corrects the draft on the Review screen and only then can
 * confirm. Two hard rules, both enforced in .kiro/specs/motor-preguntas/:
 *
 *   1. A model output is a suggestion with a confidence, never a committed value.
 *   2. No personal identifier is sent to the model. The transcript is stripped of
 *      names, DNI numbers and phone numbers before it leaves the device boundary.
 *
 * Owner: [A].
 */
import type { DraftTerms } from '@/shared/types';

export interface Suggestion<T> {
  value: T;
  /** 0 to 1. Below the review threshold the field is shown empty, not guessed. */
  confidence: number;
}

export type SuggestedTerms = {
  [K in keyof DraftTerms]: Suggestion<DraftTerms[K]> | null;
};

export interface StructureOptions {
  locale: 'es-PE' | 'en-US';
  /** Transcript after local redaction. See redactTranscript. */
  transcript: string;
}

/** Fields below this confidence are left blank for the user to fill in. */
export const REVIEW_THRESHOLD = 0.7;

export function redactTranscript(_raw: string): string {
  throw new Error('Not implemented: see .kiro/specs/motor-preguntas/tasks.md');
}

export async function structureTerms(_options: StructureOptions): Promise<SuggestedTerms> {
  throw new Error('Not implemented: see .kiro/specs/motor-preguntas/tasks.md');
}