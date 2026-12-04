/**
 * Types of the category classifier.
 *
 * Owner: [R]. Pure rules, no model and no AI. The classifier reads the signals of the
 * catalog (src/features/catalog) and two more lists kept in ./signals.ts. It never
 * reads or extracts amounts.
 *
 * Nothing in this folder comes from a spec (.kiro/specs does not exist), so all of it
 * is a propuesta pendiente de aprobación de Joshua.
 */
import type { CategoryId } from '@/features/catalog';

/**
 * What a text is classified as. The first four are the ids of the catalog. The other
 * two are decisions about whether Cuadra should take the text at all:
 *   - `no_soportado`: a kind of work the product does not cover yet.
 *   - `prohibido`: something the app must not handle.
 */
export type ClassifierCategory = CategoryId | 'no_soportado' | 'prohibido';

export interface Classification {
  readonly category: ClassifierCategory;
  /** From 0 to 1, from the formula documented in ./classify.ts. */
  readonly confidence: number;
  /**
   * The signals that were found, as they are written in the data (with accents).
   * In catalog order, never in the order of the text. Empty when none was found.
   */
  readonly matchedSignals: readonly string[];
}

/** The lists of signals the classifier compares against. */
export interface SignalConfig {
  /** Signals of something the app must not handle. See FORBIDDEN_SIGNALS. */
  readonly forbidden: readonly string[];
  /** Signals of kinds of work the product does not cover yet. */
  readonly unsupported: readonly string[];
  /** Signals of each catalog category. The fallback category has none. */
  readonly categories: Readonly<Record<CategoryId, readonly string[]>>;
}
