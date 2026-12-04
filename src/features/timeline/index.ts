/**
 * The append-only event log.
 *
 * Owner: [R]. Nothing is ever edited or deleted. A correction is a new event
 * that points at the old one, because a history that can be rewritten is not
 * evidence of anything.
 *
 * Each event stores the hash of its predecessor, so a gap or an alteration is
 * detectable by anyone reading the chain.
 */
import type { AgreementEvent } from '@/shared/types';

export async function append(
  _event: Omit<AgreementEvent, 'id' | 'seq' | 'hash' | 'prevHash' | 'certifiedAt'>,
): Promise<AgreementEvent> {
  throw new Error('Not implemented: .kiro/specs/data-model-and-security/tasks.md');
}

export function subscribe(
  _agreementId: string,
  _onChange: (events: readonly AgreementEvent[]) => void,
): () => void {
  throw new Error('Not implemented: .kiro/specs/data-model-and-security/tasks.md');
}

export interface ChainCheck {
  valid: boolean;
  /**
   * First position where the chain does not hold: an altered event, a missing
   * seq, or the seq after the last event when `chainHead` shows a cut-off.
   */
  brokenAtSeq: number | null;
}

/**
 * Async because SHA-256 in the browser is. Pass the agreement's `chainHead` to
 * also detect events cut off from the end. See ./chain.ts.
 */
export { verifyChain } from './chain';