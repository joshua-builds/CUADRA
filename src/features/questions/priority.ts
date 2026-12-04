/**
 * The order in which missing fields are asked.
 *
 * Owner: [R]. Data only. The catalog has no priority and is not changed: this table
 * lives here instead.
 *
 * Propuesta pendiente de aprobación de Joshua: the order and the limit below.
 */

/**
 * Field ids, first to last: what the work is, then how much, then when. A field not
 * in this list comes after these, in the order of the catalog, so ties are never
 * broken by chance.
 */
export const QUESTION_PRIORITY: readonly string[] = ['alcance', 'monto_total', 'plazo'];

/** The most questions asked at once. */
export const MAX_QUESTIONS = 3;
