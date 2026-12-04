/**
 * The lists of signals the classifier uses, as data.
 *
 * Owner: [R]. No logic about matching lives here: ./classify.ts does that.
 *
 * Signals are short lowercase words and phrases in Peruvian Spanish. They are
 * compared after normalising both sides (no accents, no capitals, no punctuation),
 * so they may be written naturally, with accents. A signal never repeats in two
 * lists, after normalising.
 *
 * The signals of the four catalog categories are not copied here: they come from
 * src/features/catalog.
 */
import { CATALOG, CATEGORY_IDS, type CategoryId } from '@/features/catalog';
import type { SignalConfig } from './types';

/**
 * Signals of something the app must not handle.
 *
 * EMPTY ON PURPOSE. No document in the repository lists what Cuadra must refuse to
 * handle. The steering files say what it must never claim to be (a payment
 * processor, a collector, a guarantor, a credit bureau, a tax receipt, an arbitrator:
 * .kiro/steering/product-rules.md) and docs/05-riesgos.md names loans with
 * disproportionate rates as a risk to detect, but neither is a list of forbidden
 * content. Inventing one would be deciding policy, so the list is left empty until
 * Joshua provides it. With it empty, the classifier never answers `prohibido`.
 *
 * Propuesta pendiente de aprobación de Joshua: the list itself, and where it should
 * come from.
 */
export const FORBIDDEN_SIGNALS: readonly string[] = [];

/** Kinds of work that docs/01-problema-y-usuarios.md names and the catalog does not cover. */
export type UnsupportedVertical = 'electricidad' | 'mudanza' | 'evento' | 'agro';

/**
 * Signals of kinds of work the product does not support yet, by vertical.
 *
 * Propuesta pendiente de aprobación de Joshua: the whole list. The verticals come
 * from docs/01-problema-y-usuarios.md (electricista in the users, and mudanzas,
 * servicios de eventos and compra adelantada en agro among the verticals). "Compra
 * adelantada" is the document's own wording. The words are proposals.
 */
export const UNSUPPORTED_SIGNALS: Readonly<Record<UnsupportedVertical, readonly string[]>> = {
  electricidad: ['electricista', 'electricidad', 'eléctrico', 'eléctrica', 'tomacorriente', 'cableado'],
  mudanza: ['mudanza', 'mudancero', 'mudarse', 'flete', 'estibadores'],
  evento: ['evento', 'eventos', 'fiesta', 'matrimonio', 'boda', 'catering', 'banquete'],
  agro: ['cosecha', 'siembra', 'chacra', 'cultivo', 'agricultor', 'compra adelantada'],
};

/** The signals of every catalog category, taken from the catalog. */
const CATEGORY_SIGNALS = Object.fromEntries(
  CATEGORY_IDS.map((id) => [id, CATALOG[id].signals]),
) as Record<CategoryId, readonly string[]>;

/** The lists the classifier uses unless it is given others. */
export const DEFAULT_SIGNALS: SignalConfig = {
  forbidden: FORBIDDEN_SIGNALS,
  unsupported: Object.values(UNSUPPORTED_SIGNALS).flat(),
  categories: CATEGORY_SIGNALS,
};
