/**
 * Category classifier (step 9B).
 *
 * Owner: [R]. Plain rules over the signals of the catalog: no model, no AI, no
 * network, no clock, no randomness. See ./classify.ts for how a text is decided and
 * how confidence is computed.
 *
 * Everything here is a propuesta pendiente de aprobación de Joshua: no spec
 * (.kiro/specs) exists for it.
 */
export { LOW_CONFIDENCE, classify, confidenceFor } from './classify';
export { normalize, tokenize } from './normalize';
export {
  DEFAULT_SIGNALS,
  FORBIDDEN_SIGNALS,
  UNSUPPORTED_SIGNALS,
  type UnsupportedVertical,
} from './signals';
export type { Classification, ClassifierCategory, SignalConfig } from './types';
