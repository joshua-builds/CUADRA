/**
 * Errors raised by the event log.
 *
 * Owner: [J]. Codes only, never user-facing text and never the event's content.
 */

/** The agreement's chainHead does not match its stored log. Something is corrupt. */
export class ChainInconsistentError extends Error {
  constructor() {
    super('The chain head does not match the stored events.');
    this.name = 'ChainInconsistentError';
  }
}

/** Other writers kept moving the head and the event could not be placed. Retry later. */
export class ChainConflictError extends Error {
  constructor() {
    super('Could not append: the chain kept changing. Try again.');
    this.name = 'ChainConflictError';
  }
}
