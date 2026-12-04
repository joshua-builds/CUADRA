/**
 * Category: genérico.
 *
 * Owner: [R]. Data only. The fallback: it is used when no signal is clear, so it asks
 * for the least that still makes a complete agreement (what, amount and deadline,
 * as signableTermsSchema asks) and has no signals of its own. No spec defines this
 * category, so all of it is a propuesta pendiente de aprobación de Joshua. It holds
 * no price, range or reference amount.
 */
import {
  ADICIONALES_OPCIONAL,
  ALCANCE,
  EXCLUYE_OPCIONAL,
  GARANTIA,
  INCLUYE_OPCIONAL,
  LUGAR,
  MONTO_TOTAL,
  PLAZO,
} from './fields';
import type { Category } from './types';

export const GENERICO: Category = {
  id: 'generico',
  label: 'Otro trabajo o acuerdo',
  description: 'Cualquier trabajo, servicio o compra que no encaja en las otras categorías.',
  isFallback: true,
  fields: [
    ALCANCE,
    MONTO_TOTAL,
    PLAZO,
    LUGAR,
    INCLUYE_OPCIONAL,
    EXCLUYE_OPCIONAL,
    ADICIONALES_OPCIONAL,
    GARANTIA,
    // Propuesta pendiente de aprobación de Joshua.
    {
      id: 'entrega',
      label: 'Qué se entrega al final',
      type: 'text',
      required: false,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
  ],
  // Propuesta pendiente de aprobación de Joshua. Titles only, never amounts.
  stageSuggestions: [
    { id: 'inicio', title: 'Inicio del trabajo' },
    { id: 'avance', title: 'Avance' },
    { id: 'entrega', title: 'Entrega' },
  ],
  signals: [],
};
