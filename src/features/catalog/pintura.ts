/**
 * Category: pintura.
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

export const PINTURA: Category = {
  id: 'pintura',
  label: 'Pintura',
  description: 'Pintar paredes, techos, fachadas o rejas.',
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
    // Propuesta pendiente de aprobación de Joshua: the fields below are specific to painting.
    {
      id: 'superficies',
      label: 'Ambientes o superficies a pintar',
      type: 'list',
      required: true,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
    {
      id: 'manos',
      label: 'Cantidad de manos de pintura',
      type: 'number',
      required: false,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
    {
      id: 'pintura_tipo',
      label: 'Tipo o marca de la pintura',
      type: 'text',
      required: false,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
    {
      id: 'preparacion',
      label: 'Preparación de las paredes: resane, lijado o empaste',
      type: 'text',
      required: false,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
    {
      id: 'andamios_pone',
      label: 'Quién pone andamios o escaleras',
      type: 'choice',
      required: false,
      termsKey: null,
      isPrice: false,
      inferable: true,
      choices: WHO_PUTS_OR_NOBODY,
    },
  ],
  // Propuesta pendiente de aprobación de Joshua. Titles only, never amounts.
  stageSuggestions: [
    { id: 'materiales', title: 'Compra de pintura y materiales' },
    { id: 'preparacion', title: 'Preparación de las paredes' },
    { id: 'primera_mano', title: 'Primera mano' },
    { id: 'segunda_mano', title: 'Segunda mano y detalles' },
    { id: 'entrega', title: 'Limpieza y entrega' },
  ],
  // Propuesta pendiente de aprobación de Joshua. Compared without accents or capitals.
  signals: [
    'pintar',
    'pintura',
    'pintor',
    'repintar',
    'látex',
    'esmalte',
    'temple',
    'empastar',
    'imprimante',
    'barniz',
  ],
};
