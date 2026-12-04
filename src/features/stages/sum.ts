/**
 * Adding up stage amounts.
 *
 * Owner: [R]. Lives apart from index.ts so validation.ts can use it without a
 * circular import. index.ts re-exports it, so `sumStages` is still reached from
 * the stages module.
 */
import type { Money, Stage } from '@/shared/types';

/**
 * Total of the stages, in the currency of the first one. It does not check that
 * the currencies match: validateStagePlan does that before adding.
 */
export function sumStages(stages: readonly Stage[]): Money | null {
  const first = stages[0];
  if (!first) return null;
  return {
    currency: first.amount.currency,
    minorUnits: stages.reduce((total, stage) => total + stage.amount.minorUnits, 0),
  };
}
