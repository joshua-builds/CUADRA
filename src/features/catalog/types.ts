/**
 * Types of the agreement catalog.
 *
 * Owner: [R].
 *
 * The catalog is data: which fields an agreement of each kind should have, which of
 * them are prices, which stages usually come with it, and which words help to
 * recognise the category. It has no logic. The classifier and the question engine
 * (later steps) read it. Nothing here uses Firebase, the network, the clock or
 * randomness.
 *
 * Names follow src/shared/types.ts: a field that fills part of an agreement points
 * at the `DraftTerms` key it fills (`what`, `amount`, `deadline`, `includes`,
 * `excludes`, `place`), and roles are `provider` and `client`.
 *
 * No spec exists for this yet (.kiro/specs/catalogo-acuerdos is not in the tree), so
 * everything in src/features/catalog is a propuesta pendiente de aprobación de Joshua.
 */
import type { DraftTerms } from '@/shared/types';

/** Stable ids, ASCII, no accents. They are keys in data, never shown to the user. */
export type CategoryId = 'pintura' | 'gasfiteria' | 'albanileria' | 'generico';

export type FieldType = 'text' | 'list' | 'money' | 'date' | 'number' | 'choice' | 'yes_no';

export interface Choice {
  /** Stable id. For "who puts it" questions the ids are the roles of types.ts plus `both`. */
  readonly id: string;
  /** Spanish, shown to the user. */
  readonly label: string;
}

interface FieldBase {
  /** Stable id, snake_case, ASCII. Unique inside its category. */
  readonly id: string;
  /** Spanish, shown to the user. */
  readonly label: string;
  /** Needed for the agreement to count as complete. */
  readonly required: boolean;
  /**
   * The `DraftTerms` key this field fills, or null when `DraftTerms` has no slot for
   * it yet. Fields with null have nowhere to be stored until Joshua decides (new
   * fields in types.ts, or folding them into `what`, `includes` and `excludes`).
   */
  readonly termsKey: keyof DraftTerms | null;
}

/**
 * A price or an amount of money. Only the user dictates it: it is never inferred and
 * never invented, not by a rule and not by a model. The type makes that a compile
 * error to break: `inferable` can only be `false`, and `money` fields can only be
 * price fields.
 */
export interface PriceField extends FieldBase {
  readonly type: 'money';
  readonly isPrice: true;
  readonly inferable: false;
}

export interface ChoiceField extends FieldBase {
  readonly type: 'choice';
  readonly isPrice: false;
  readonly inferable: boolean;
  /** At least two options, each with a unique id. */
  readonly choices: readonly [Choice, Choice, ...Choice[]];
}

export interface PlainField extends FieldBase {
  readonly type: 'text' | 'list' | 'date' | 'number' | 'yes_no';
  readonly isPrice: false;
  /**
   * Whether a suggestion may fill it. A suggestion is still only a suggestion: the
   * user corrects it, and below the review threshold the field stays blank.
   */
  readonly inferable: boolean;
}

export type CatalogField = PriceField | ChoiceField | PlainField;

/** A typical stage, as a suggestion. It never carries an amount. */
export interface StageSuggestion {
  /** Stable id, snake_case, ASCII. Unique inside its category. */
  readonly id: string;
  /** Spanish. A stage title as `planStages` takes it. */
  readonly title: string;
}

export interface Category {
  readonly id: CategoryId;
  /** Spanish, shown to the user. */
  readonly label: string;
  /** One short sentence in Spanish. */
  readonly description: string;
  /** True only for the category used when no signal is clear. */
  readonly isFallback: boolean;
  readonly fields: readonly CatalogField[];
  readonly stageSuggestions: readonly StageSuggestion[];
  /**
   * Short lowercase words and phrases in Peruvian Spanish that point at this
   * category. They are meant to be compared without accents or capitals. The
   * fallback category has none.
   */
  readonly signals: readonly string[];
}
