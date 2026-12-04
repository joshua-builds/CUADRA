/**
 * Which questions to ask next.
 *
 * Owner: [R]. Pure rules: the same category and answers always give the same result.
 * No model, no network, no clock, no randomness.
 *
 * What it does:
 *   - Looks only at the REQUIRED fields of the category that are still missing.
 *   - Orders them by QUESTION_PRIORITY, then by the order of the catalog.
 *   - Returns at most MAX_QUESTIONS.
 *   - For `no_soportado` and `prohibido` it asks nothing and says so in the status.
 *   - When nothing required is missing it asks nothing and the status is `completo`.
 *
 * Prices: a price question only asks the user to say the amount. The result never
 * proposes, suggests, fills in or computes an amount, a range, an average or a
 * default, and an inferred price answer is ignored (see ./answers.ts).
 *
 * Every rule here is a propuesta pendiente de aprobación de Joshua.
 */
import { CATALOG, type CatalogField } from '@/features/catalog';
import type { ClassifierCategory } from '@/features/classifier';
import { stateOf } from './answers';
import { MAX_QUESTIONS, QUESTION_PRIORITY } from './priority';
import type { Answers, Question, QuestionResult } from './types';

function toQuestion(field: CatalogField): Question {
  const base = {
    fieldId: field.id,
    text: field.label,
    type: field.type,
    isPrice: field.isPrice,
    termsKey: field.termsKey,
    hasDestination: field.termsKey !== null,
  };
  return field.type === 'choice' ? { ...base, choices: field.choices } : base;
}

export function nextQuestions(category: ClassifierCategory, answers: Answers): QuestionResult {
  if (category === 'no_soportado' || category === 'prohibido') {
    return { status: category, questions: [], missingRequired: 0, ignoredInferred: [] };
  }
  if (!Object.hasOwn(CATALOG, category)) {
    throw new RangeError(`Unknown category: ${String(category)}`);
  }

  const fields = CATALOG[category].fields;
  const missing: CatalogField[] = [];
  const ignored: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    const state = stateOf(field, Object.hasOwn(answers, field.id) ? answers[field.id] : undefined);
    if (state === 'answered') continue;
    missing.push(field);
    if (state === 'ignored') ignored.push(field.id);
  }

  // Fields in QUESTION_PRIORITY first, in that order; the rest follow in catalog order.
  const rank = (field: CatalogField): number => {
    const position = QUESTION_PRIORITY.indexOf(field.id);
    return position === -1 ? QUESTION_PRIORITY.length + fields.indexOf(field) : position;
  };
  const ordered = [...missing].sort((a, b) => rank(a) - rank(b));

  return {
    status: missing.length === 0 ? 'completo' : 'pendiente',
    questions: ordered.slice(0, MAX_QUESTIONS).map(toQuestion),
    missingRequired: missing.length,
    ignoredInferred: ignored,
  };
}
