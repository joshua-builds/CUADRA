/**
 * The agreement catalog: data only, no logic.
 *
 * Owner: [R]. Four categories (pintura, gasfitería, albañilería and genérico), each
 * with its fields, its typical stages and the words that point at it. The classifier
 * and the question engine of the next steps read it.
 *
 * Rules the data follows (tests/unit/catalog.test.ts checks them):
 *   - Price and amount fields are `money` fields, and only the user dictates them:
 *     they are never inferred and never invented. No price, range or reference
 *     amount appears anywhere.
 *   - Stage suggestions are titles, never amounts.
 *   - `generico` is the fallback when no signal is clear.
 *
 * The whole catalog is a propuesta pendiente de aprobación de Joshua: no spec
 * (.kiro/specs/catalogo-acuerdos) exists yet.
 */
import { ALBANILERIA } from './albanileria';
import { GASFITERIA } from './gasfiteria';
import { GENERICO } from './generico';
import { PINTURA } from './pintura';
import type { Category, CategoryId } from './types';

export type {
  CatalogField,
  Category,
  CategoryId,
  Choice,
  ChoiceField,
  FieldType,
  PlainField,
  PriceField,
  StageSuggestion,
} from './types';

/** Every category id, in the order they are offered. */
export const CATEGORY_IDS = ['pintura', 'gasfiteria', 'albanileria', 'generico'] as const;

/** The category used when no signal is clear. */
export const FALLBACK_CATEGORY_ID: CategoryId = 'generico';

export const CATALOG: Readonly<Record<CategoryId, Category>> = {
  pintura: PINTURA,
  gasfiteria: GASFITERIA,
  albanileria: ALBANILERIA,
  generico: GENERICO,
};
