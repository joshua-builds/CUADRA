/**
 * Category: gasfitería.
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
  WHO_PUTS,
} from './fields';
import type { Category } from './types';

export const GASFITERIA: Category = {
  id: 'gasfiteria',
  label: 'Gasfitería',
  description: 'Instalar o reparar tuberías, desagües, caños, inodoros y termas.',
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
    // Propuesta pendiente de aprobación de Joshua: the fields below are specific to plumbing.
    {
      id: 'puntos',
      label: 'Puntos o artefactos a instalar o reparar',
      type: 'list',
      required: true,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
    {
      id: 'rotura_repone',
      label: 'Quién repone lo que se rompa en paredes o pisos',
      type: 'choice',
      required: true,
      termsKey: null,
      isPrice: false,
      inferable: true,
      choices: WHO_PUTS,
    },
    {
      id: 'prueba_fugas',
      label: 'Se prueba que no haya fugas al terminar',
      type: 'yes_no',
      required: false,
      termsKey: null,
      isPrice: false,
      inferable: true,
    },
  ],
  // Propuesta pendiente de aprobación de Joshua. Titles only, never amounts.
  stageSuggestions: [
    { id: 'revision', title: 'Revisión del lugar y materiales' },
    { id: 'trabajo', title: 'Instalación o reparación' },
    { id: 'prueba', title: 'Prueba y entrega' },
  ],
  // Propuesta pendiente de aprobación de Joshua. Compared without accents or capitals.
  signals: [
    'gasfitero',
    'gasfitería',
    'caño',
    'grifería',
    'tubería',
    'desagüe',
    'fuga de agua',
    'inodoro',
    'terma',
    'llave de paso',
  ],
};
