/**
 * Telling whether a field has been answered.
 *
 * Owner: [R]. Pure. Propuesta pendiente de aprobación de Joshua: the rules below.
 *
 * An answer counts when it has a value of the right shape for the field's type and
 * it may be used:
 *   - an answer that is not marked `user` is inferred. It counts only when the field
 *     may be inferred (`inferable` in the catalog). A price never may be, so an
 *     inferred price is ignored and the field stays missing;
 *   - a price must be a valid amount of money (whole minor units and a currency),
 *     checked with the same schema as the rest of the app. Nothing is ever computed,
 *     rounded or filled in.
 */
import type { CatalogField } from '@/features/catalog';
import { moneySchema } from '@/shared/schemas';
import type { Answer } from './types';

/** Whether `value` is a usable answer for the field, ignoring where it came from. */
export function hasValue(field: CatalogField, value: unknown): boolean {
  switch (field.type) {
    case 'text':
    case 'date':
      return typeof value === 'string' && value.trim() !== '';
    case 'list':
      return Array.isArray(value) && value.some((item) => typeof item === 'string' && item.trim() !== '');
    case 'money':
      return moneySchema.safeParse(value).success;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'yes_no':
      return typeof value === 'boolean';
    case 'choice':
      return typeof value === 'string' && field.choices.some((choice) => choice.id === value);
  }
}

export type AnswerState = 'answered' | 'missing' | 'ignored';

/**
 * - `answered`: it counts.
 * - `missing`: there is no usable answer.
 * - `ignored`: there is an answer, but it was inferred for a field that is never
 *   inferred, so it does not count.
 */
export function stateOf(field: CatalogField, answer: Answer | undefined): AnswerState {
  if (!answer || !hasValue(field, answer.value)) return 'missing';
  if (answer.source !== 'user' && !field.inferable) return 'ignored';
  return 'answered';
}
