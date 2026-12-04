/**
 * Fields that several categories share.
 *
 * Owner: [R]. Data only. No spec defines these fields yet, so every field and every
 * label here is a propuesta pendiente de aprobación de Joshua.
 *
 * No field carries a price, a range or a reference amount. The only price fields
 * are the two `money` ones, and only the user dictates them.
 */
import type { CatalogField, Choice } from './types';

/** Who puts something. The ids `provider` and `client` are the roles of types.ts. */
export const WHO_PUTS: readonly [Choice, Choice, ...Choice[]] = [
  { id: 'provider', label: 'Lo pone quien hace el trabajo' },
  { id: 'client', label: 'Lo pone quien paga' },
  { id: 'both', label: 'Cada uno pone una parte' },
];

/** Same, for things that may not be needed at all. */
export const WHO_PUTS_OR_NOBODY: readonly [Choice, Choice, ...Choice[]] = [
  ...WHO_PUTS,
  { id: 'nobody', label: 'No hace falta' },
];

// ---------- The three fields every agreement needs before it can be confirmed ----------
// They match signableTermsSchema in src/shared/schemas.ts: what, amount and deadline.

export const ALCANCE: CatalogField = {
  id: 'alcance',
  label: 'Trabajo a realizar',
  type: 'text',
  required: true,
  termsKey: 'what',
  isPrice: false,
  inferable: true,
};

/** Price. Only the user dictates it. */
export const MONTO_TOTAL: CatalogField = {
  id: 'monto_total',
  label: 'Monto total',
  type: 'money',
  required: true,
  termsKey: 'amount',
  isPrice: true,
  inferable: false,
};

export const PLAZO: CatalogField = {
  id: 'plazo',
  label: 'Fecha de entrega',
  type: 'date',
  required: true,
  termsKey: 'deadline',
  isPrice: false,
  inferable: true,
};

// ---------- Optional in every category ----------

/** Never required: a place is kept only when the user chooses to write it. */
export const LUGAR: CatalogField = {
  id: 'lugar',
  label: 'Lugar del trabajo',
  type: 'text',
  required: false,
  termsKey: 'place',
  isPrice: false,
  inferable: true,
};

export const GARANTIA: CatalogField = {
  id: 'garantia',
  label: 'Garantía del trabajo',
  type: 'text',
  required: false,
  termsKey: null,
  isPrice: false,
  inferable: true,
};

// ---------- What is and is not included: required for the trades, optional otherwise ----------

export const INCLUYE_OBLIGATORIO: CatalogField = {
  id: 'incluye',
  label: 'Qué incluye',
  type: 'list',
  required: true,
  termsKey: 'includes',
  isPrice: false,
  inferable: true,
};

export const EXCLUYE_OBLIGATORIO: CatalogField = {
  id: 'excluye',
  label: 'Qué no incluye',
  type: 'list',
  required: true,
  termsKey: 'excludes',
  isPrice: false,
  inferable: true,
};

export const INCLUYE_OPCIONAL: CatalogField = {
  id: 'incluye',
  label: 'Qué incluye',
  type: 'list',
  required: false,
  termsKey: 'includes',
  isPrice: false,
  inferable: true,
};

export const EXCLUYE_OPCIONAL: CatalogField = {
  id: 'excluye',
  label: 'Qué no incluye',
  type: 'list',
  required: false,
  termsKey: 'excludes',
  isPrice: false,
  inferable: true,
};

// ---------- Shared by the trades (pintura, gasfitería, albañilería) ----------

export const MATERIALES_PONE: CatalogField = {
  id: 'materiales_pone',
  label: 'Quién pone los materiales',
  type: 'choice',
  required: true,
  termsKey: null,
  isPrice: false,
  inferable: true,
  choices: WHO_PUTS,
};

/** Price. Only the user dictates it. */
export const MONTO_MATERIALES: CatalogField = {
  id: 'monto_materiales',
  label: 'Monto de los materiales, si no están en el monto total',
  type: 'money',
  required: false,
  termsKey: null,
  isPrice: true,
  inferable: false,
};

/** The classic dispute: the price moves halfway through. This asks how extras are agreed. */
export const ADICIONALES: CatalogField = {
  id: 'adicionales',
  label: 'Qué pasa si aparece trabajo adicional',
  type: 'text',
  required: true,
  termsKey: null,
  isPrice: false,
  inferable: true,
};

export const ADICIONALES_OPCIONAL: CatalogField = {
  id: 'adicionales',
  label: 'Qué pasa si aparece trabajo adicional',
  type: 'text',
  required: false,
  termsKey: null,
  isPrice: false,
  inferable: true,
};

export const LIMPIEZA: CatalogField = {
  id: 'limpieza',
  label: 'Quién limpia al terminar',
  type: 'choice',
  required: false,
  termsKey: null,
  isPrice: false,
  inferable: true,
  choices: WHO_PUTS,
};
