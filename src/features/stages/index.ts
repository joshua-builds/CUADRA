/**
 * Stages and simulated payments.
 *
 * Owner: [R]. No money moves anywhere in this product. Every payment is
 * simulated, and the interface says so on each screen that shows one. Shipping
 * real payments would require a licensed provider and a different compliance
 * posture entirely. See .kiro/steering/product-rules.md.
 */
import type { Money, Stage, StageStatus } from '@/shared/types';
import { canTransitionStage } from '@/shared/transitions';

export { canTransitionStage };
// Same re-export as origin/rogger/logica, so the catalog tests import it from here.
export { MAX_STAGES, MIN_STAGES } from './validation';

export interface StageInput {
  title: string;
  amount: Money;
  dueDate: string | null;
}

/** Stage amounts must sum to the agreement total, or the split is rejected. */
export async function planStages(_agreementId: string, _stages: StageInput[]): Promise<Stage[]> {
  throw new Error('Not implemented: .kiro/specs/stages-and-simulated-payments/tasks.md');
}

export function subscribe(
  _agreementId: string,
  _onChange: (stages: readonly Stage[]) => void,
): () => void {
  throw new Error('Not implemented: .kiro/specs/stages-and-simulated-payments/tasks.md');
}

export async function setStatus(
  _stageId: string,
  _from: StageStatus,
  _to: StageStatus,
): Promise<Stage> {
  throw new Error('Not implemented: .kiro/specs/stages-and-simulated-payments/tasks.md');
}

/** Records a fake settlement. Returns a reference prefixed "SIM-" so it can never
 *  be mistaken for a real transaction id in a log or a screenshot. */
export async function simulatePayment(_stageId: string): Promise<string> {
  throw new Error('Not implemented: .kiro/specs/stages-and-simulated-payments/tasks.md');
}

export function sumStages(stages: readonly Stage[]): Money | null {
  const first = stages[0];
  if (!first) return null;
  return {
    currency: first.amount.currency,
    minorUnits: stages.reduce((total, stage) => total + stage.amount.minorUnits, 0),
  };
}