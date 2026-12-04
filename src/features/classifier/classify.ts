/**
 * The category classifier: plain rules, no model, no AI.
 *
 * Owner: [R]. Pure: the same text and the same lists always give the same answer.
 * No network, no clock, no randomness. It reads no amounts: digits are kept in the
 * normalised text but nothing looks at them, so "por 500" and "por 5000" classify
 * the same.
 *
 * How a text is classified, in this order:
 *   1. Empty text (nothing left after normalising): `generico`, confidence 0.
 *   2. Any `prohibido` signal found: `prohibido`.
 *   3. Any `no_soportado` signal found: `no_soportado`.
 *   4. Otherwise each catalog category scores the number of its own signals found.
 *      The highest score wins. With no signal at all, or with a tie at the top
 *      between two or more categories, the answer is `generico` with low confidence.
 *
 * Matching is by whole word: the text and each signal are normalised (lowercase, no
 * accents, no punctuation, single spaces) and split into words, and a signal matches
 * when its words appear together, in order, as whole words of the text. "terma"
 * does not match "termales". There is no stemming, so "pinturas" does not match
 * "pintura". A signal counts once however many times it appears.
 *
 * Confidence, from 0 to 1, for a decided category with `k` distinct signals found
 * and `r` signals found for other catalog categories:
 *
 *     strength   = 1 - 0.5^k           (1 signal: 0.5, 2: 0.75, 3: 0.875, 4: 0.9375)
 *     purity     = k / (k + r)         (1 when no other category had a signal)
 *     confidence = strength * purity   (rounded to 4 decimals)
 *
 * For `prohibido` and `no_soportado`, `k` is the number of signals of that list found
 * and `r` is 0. For the `generico` fallback (no signal, or a tie) the confidence is
 * LOW_CONFIDENCE, and for an empty text it is 0.
 *
 * Every constant and the formula are a propuesta pendiente de aprobación de Joshua.
 */
import { CATEGORY_IDS, FALLBACK_CATEGORY_ID, type CategoryId } from '@/features/catalog';
import { tokenize } from './normalize';
import { DEFAULT_SIGNALS } from './signals';
import type { Classification, SignalConfig } from './types';

/** Confidence of `generico` when no signal is clear. Propuesta pendiente de aprobación de Joshua. */
export const LOW_CONFIDENCE = 0.2;

/** Whether `phrase` appears in `tokens` as consecutive whole words. */
function containsPhrase(tokens: readonly string[], phrase: readonly string[]): boolean {
  for (let start = 0; start + phrase.length <= tokens.length; start += 1) {
    if (phrase.every((word, offset) => tokens[start + offset] === word)) return true;
  }
  return false;
}

/** The signals of `signals` found in `tokens`, as written in the data, in list order. */
function findSignals(tokens: readonly string[], signals: readonly string[]): string[] {
  const found: string[] = [];
  for (const signal of signals) {
    const phrase = tokenize(signal);
    if (phrase.length === 0 || found.includes(signal)) continue;
    if (containsPhrase(tokens, phrase)) found.push(signal);
  }
  return found;
}

/** strength * purity, rounded to 4 decimals. See the header. */
export function confidenceFor(matched: number, rivals: number): number {
  if (matched <= 0) return 0;
  const strength = 1 - 0.5 ** matched;
  const purity = matched / (matched + rivals);
  return Math.round(strength * purity * 10_000) / 10_000;
}

export function classify(text: string, signals: SignalConfig = DEFAULT_SIGNALS): Classification {
  const tokens = tokenize(text);
  if (tokens.length === 0) {
    return { category: FALLBACK_CATEGORY_ID, confidence: 0, matchedSignals: [] };
  }

  const forbidden = findSignals(tokens, signals.forbidden);
  if (forbidden.length > 0) {
    return { category: 'prohibido', confidence: confidenceFor(forbidden.length, 0), matchedSignals: forbidden };
  }

  const unsupported = findSignals(tokens, signals.unsupported);
  if (unsupported.length > 0) {
    return {
      category: 'no_soportado',
      confidence: confidenceFor(unsupported.length, 0),
      matchedSignals: unsupported,
    };
  }

  const found = new Map<CategoryId, string[]>();
  for (const id of CATEGORY_IDS) {
    if (id === FALLBACK_CATEGORY_ID) continue;
    found.set(id, findSignals(tokens, signals.categories[id]));
  }
  const scores = [...found.entries()].map(([id, matched]) => ({ id, matched }));
  const top = Math.max(0, ...scores.map((s) => s.matched.length));
  const leaders = scores.filter((s) => s.matched.length === top && top > 0);

  if (leaders.length === 0) {
    return { category: FALLBACK_CATEGORY_ID, confidence: LOW_CONFIDENCE, matchedSignals: [] };
  }
  if (leaders.length > 1) {
    return {
      category: FALLBACK_CATEGORY_ID,
      confidence: LOW_CONFIDENCE,
      matchedSignals: leaders.flatMap((s) => s.matched),
    };
  }

  const [winner] = leaders;
  if (!winner) return { category: FALLBACK_CATEGORY_ID, confidence: LOW_CONFIDENCE, matchedSignals: [] };
  const rivals = scores.reduce((sum, s) => (s.id === winner.id ? sum : sum + s.matched.length), 0);
  return {
    category: winner.id,
    confidence: confidenceFor(winner.matched.length, rivals),
    matchedSignals: winner.matched,
  };
}
