/**
 * Errors raised by the agreement lifecycle.
 *
 * Owner: [J]. They carry codes and field names, never user-facing text and never
 * the values a user typed: the screens own the wording (see i18n-voice.md).
 */
import type { AgreementStatus } from '@/shared/types';

/** The input does not pass validation. `paths` are field names such as "what". */
export class InvalidAgreementInputError extends Error {
  constructor(readonly paths: readonly string[]) {
    super(`Invalid agreement input: ${paths.join(', ')}`);
    this.name = 'InvalidAgreementInputError';
  }
}

/** The agreement does not exist, or the current user is not part of it. */
export class AgreementNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`Agreement not found: ${id}`);
    this.name = 'AgreementNotFoundError';
  }
}

/** The user takes part in the agreement but may not do this. */
export class AccessDeniedError extends Error {
  constructor() {
    super('This user may not do that.');
    this.name = 'AccessDeniedError';
  }
}

/** The terms can no longer change: signed, or the agreement is closed. */
export class TermsFrozenError extends Error {
  constructor(readonly status: AgreementStatus) {
    super(`Terms cannot change in status ${status}.`);
    this.name = 'TermsFrozenError';
  }
}

/** The caller acted on an older status than the one stored. Reload and retry. */
export class StaleStatusError extends Error {
  constructor(
    readonly expected: AgreementStatus,
    readonly actual: AgreementStatus,
  ) {
    super(`Expected status ${expected}, found ${actual}.`);
    this.name = 'StaleStatusError';
  }
}

/** Fields still missing before the creator may sign. */
export class IncompleteTermsError extends Error {
  constructor(readonly missing: readonly string[]) {
    super(`Terms are not complete: ${missing.join(', ')}`);
    this.name = 'IncompleteTermsError';
  }
}
