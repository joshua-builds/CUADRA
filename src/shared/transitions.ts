/**
 * The agreement state machine.
 *
 * Owner: [A]. Shared on purpose: the client uses it to decide what to show, and
 * the same table is mirrored in firestore.rules so a malicious client cannot
 * skip a step. If you edit this file, edit the rules and tests/rules in the same
 * pull request. See .kiro/specs/data-model-and-security/.
 */
import type { AgreementStatus, StageStatus } from './types';

export const AGREEMENT_TRANSITIONS: Readonly<
  Record<AgreementStatus, readonly AgreementStatus[]>
> = {
  draft: ['consented', 'cancelled'],
  consented: ['recorded', 'cancelled'],
  recorded: ['in_review', 'cancelled'],
  // Review can send the user back to re-record: the dictation was wrong, which
  // happens often enough that it is a normal path and not an error path.
  in_review: ['recorded', 'signed', 'cancelled'],
  signed: ['invited', 'cancelled'],
  invited: ['active', 'declined', 'expired', 'cancelled'],
  active: ['completed', 'disputed'],
  // A dispute is recoverable. Both sides can agree to carry on or to close it.
  disputed: ['active', 'completed', 'cancelled'],
  // Completed is not final: a problem can surface after delivery.
  completed: ['disputed'],
  // An expired invite can be re-issued without redoing the record.
  expired: ['invited', 'cancelled'],
  declined: [],
  cancelled: [],
};

export const STAGE_TRANSITIONS: Readonly<Record<StageStatus, readonly StageStatus[]>> = {
  pending: ['in_progress', 'disputed'],
  in_progress: ['delivered', 'disputed'],
  delivered: ['paid', 'disputed'],
  paid: ['disputed'],
  disputed: ['in_progress', 'delivered', 'paid'],
};

/** States from which nothing more can happen. */
export const TERMINAL_AGREEMENT_STATES: readonly AgreementStatus[] = ['declined', 'cancelled'];

/** States where the record is fixed and its hash must not change. */
export const IMMUTABLE_TERMS_STATES: readonly AgreementStatus[] = [
  'signed',
  'invited',
  'active',
  'declined',
  'expired',
  'completed',
  'disputed',
];

export function canTransition(from: AgreementStatus, to: AgreementStatus): boolean {
  return AGREEMENT_TRANSITIONS[from].includes(to);
}

export function canTransitionStage(from: StageStatus, to: StageStatus): boolean {
  return STAGE_TRANSITIONS[from].includes(to);
}

export function isTerminal(status: AgreementStatus): boolean {
  return TERMINAL_AGREEMENT_STATES.includes(status);
}

export function termsAreFrozen(status: AgreementStatus): boolean {
  return IMMUTABLE_TERMS_STATES.includes(status);
}

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: AgreementStatus,
    readonly to: AgreementStatus,
  ) {
    super(`Invalid agreement transition: ${from} -> ${to}`);
    this.name = 'InvalidTransitionError';
  }
}

export function assertTransition(from: AgreementStatus, to: AgreementStatus): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
}