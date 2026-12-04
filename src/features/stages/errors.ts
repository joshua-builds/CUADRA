/**
 * Errors raised by stages.
 *
 * Owner: [R]. Codes and statuses only, never user-facing text. Planning errors
 * come from ./validation (StagePlanError) and from ../agreements/errors.
 */
import type { AgreementStatus, Role, StageStatus } from '@/shared/types';

/** The stage state machine does not allow this move. */
export class InvalidStageTransitionError extends Error {
  constructor(
    readonly from: StageStatus,
    readonly to: StageStatus,
  ) {
    super(`Invalid stage transition: ${from} -> ${to}`);
    this.name = 'InvalidStageTransitionError';
  }
}

/** The stage does not exist, or the current user does not take part in its agreement. */
export class StageNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`Stage not found: ${id}`);
    this.name = 'StageNotFoundError';
  }
}

/** The caller acted on an older stage status than the one stored. Reload and retry. */
export class StaleStageStatusError extends Error {
  constructor(
    readonly expected: StageStatus,
    readonly actual: StageStatus,
  ) {
    super(`Expected stage status ${expected}, found ${actual}.`);
    this.name = 'StaleStageStatusError';
  }
}

/**
 * [R] A stage cannot be moved to `paid` with setStatus. Paying goes through
 * simulatePayment, which also stores the "SIM-" reference.
 */
export class UseSimulatePaymentError extends Error {
  constructor(readonly from: StageStatus) {
    super(`A stage cannot be moved to paid with setStatus (from ${from}). Use simulatePayment.`);
    this.name = 'UseSimulatePaymentError';
  }
}

/**
 * [R] The role that was declared may not make this stage change: only the provider
 * delivers, and only the client approves and pays.
 */
export class StageRoleError extends Error {
  constructor(
    /** The role the caller declared. */
    readonly received: Role,
    /** The role the change needs. */
    readonly required: Role,
    readonly from: StageStatus,
    readonly to: StageStatus,
  ) {
    super(`Stage change ${from} -> ${to} needs the ${required} role, not ${received}.`);
    this.name = 'StageRoleError';
  }
}

/** Stages only move while the agreement is active. */
export class AgreementNotActiveError extends Error {
  constructor(readonly status: AgreementStatus) {
    super(`Stages cannot move while the agreement is ${status}.`);
    this.name = 'AgreementNotActiveError';
  }
}
