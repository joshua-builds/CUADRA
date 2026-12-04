/**
 * Merging model suggestions into the user's draft.
 *
 * Owner: [R]. The model drafts, the user decides. Rules:
 *   - A suggestion is used only when its confidence is a number from 0 to 1 and
 *     is at or above REVIEW_THRESHOLD. Anything else, NaN included, counts as low
 *     and the field stays blank.
 *   - A suggestion only fills a blank field. It never replaces what the user
 *     already wrote. Blank means: `what` empty or only spaces, `null` for the
 *     other single-value fields, an empty list for `includes` and `excludes`.
 *   - The suggested value is parsed with the same field schema as user input. A
 *     value that does not pass stays blank.
 *
 * REVIEW_THRESHOLD (0.7) lives in src/lib/ai.ts. It is a starting value, to be
 * calibrated with real use.
 */
import type { z } from 'zod';
import { REVIEW_THRESHOLD, type Suggestion, type SuggestedTerms } from '@/lib/ai';
import { draftTermsSchema } from '@/shared/schemas';
import type { DraftTerms } from '@/shared/types';

const fields = draftTermsSchema.shape;

function isConfident(confidence: unknown): boolean {
  return (
    typeof confidence === 'number' &&
    Number.isFinite(confidence) &&
    confidence >= 0 &&
    confidence <= 1 &&
    confidence >= REVIEW_THRESHOLD
  );
}

/** The parsed suggestion, or undefined when it must be ignored. */
function usable<T>(
  suggestion: Suggestion<T> | null | undefined,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): T | undefined {
  if (!suggestion || !isConfident(suggestion.confidence)) return undefined;
  const parsed = schema.safeParse(suggestion.value);
  return parsed.success ? parsed.data : undefined;
}

export function applySuggestions(suggested: SuggestedTerms, current: DraftTerms): DraftTerms {
  const what =
    current.what.trim() === '' ? (usable(suggested.what, fields.what) ?? current.what) : current.what;
  const amount =
    current.amount === null ? (usable(suggested.amount, fields.amount) ?? null) : current.amount;
  const deadline =
    current.deadline === null ? (usable(suggested.deadline, fields.deadline) ?? null) : current.deadline;
  const includes =
    current.includes.length === 0
      ? (usable(suggested.includes, fields.includes) ?? [])
      : [...current.includes];
  const excludes =
    current.excludes.length === 0
      ? (usable(suggested.excludes, fields.excludes) ?? [])
      : [...current.excludes];
  const place =
    current.place === null ? (usable(suggested.place, fields.place) ?? null) : current.place;

  return { what, amount, deadline, includes, excludes, place };
}
