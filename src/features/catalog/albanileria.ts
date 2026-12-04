/**
 * Category: albañilería.
 *
 * Owner: [R]. Data only. No spec defines this category, so all of it is a
 * propuesta pendiente de aprobación de Joshua. It holds no price, range or
 * reference amount.
 */
import {
  ADICIONALES,
  ALCANCE,
  EXCLUYE_OBLIGATORIO,
  GARANTIA,
  INCLUYE_OBLIGATORIO,
  LIMPIEZA,
  LUGAR,
  MATERIALES_PONE,
  MONTO_MATERIALES,
  MONTO_TOTAL,
  PLAZO,
  WHO_PUTS_OR_NOBODY,
} from './fields';
import type { Category } from './types';

export const ALBANILERIA: Category = {
  id: 'albanileria',
  label: 'Albañilería',
  description: 'Construir, levantar, tarrajear o reparar con ladrillo y cemento.',
  isFallback: false,
  fields: [
    ALCANCE,
    MONTO_TOTAL,
    PLAZO,
    LUGAR,
    INCLUYE_OBLIGATORIO,
    EXCLUYE_OBLIGATORIO,
    MATERIALES_PONE,
    MONTO_MATERIALES,
    ADICIONALES,
    GARANTIA,
    LIMPIEZA,
    // Propuesta pendiente de aprobación de Joshua: the fields below are specific to masonry.
    {
      id: 'medidas',
      label: 'Medidas o metros del trabajo',
      type: 'text',
      required: true,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
    {
      id: 'acabado',
      label: 'Tipo de acabado',
      type: 'text',
      required: false,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
    {
      id: 'personal',
      label: 'Cuántas personas trabajan',
      type: 'number',
      required: false,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
    {
      id: 'desmonte_retira',
      label: 'Quién retira el desmonte',
      type: 'choice',
      required: false,
      termsKey: null,
      isPrice: false,
      inferable: true,
      choices: WHO_PUTS_OR_NOBODY,
    },
    {
      id: 'permisos',
      label: 'Permisos o planos, y quién los tramita',
      type: 'text',
      required: false,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
  ],
  // Propuesta pendiente de aprobación de Joshua. Titles only, never amounts.
  stageSuggestions: [
    { id: 'materiales', title: 'Materiales en obra' },
    { id: 'estructura', title: 'Estructura o levantado' },
    { id: 'acabado', title: 'Acabado' },
    { id: 'entrega', title: 'Limpieza y entrega' },
  ],
  // Propuesta pendiente de aprobación de Joshua. Compared without accents or capitals.
  signals: [
    'albañil',
    'albañilería',
    'maestro de obra',
    'ladrillo',
    'cemento',
    'tarrajeo',
    'tarrajear',
    'vaciado',
    'cimientos',
    'desmonte',
  ],
};
