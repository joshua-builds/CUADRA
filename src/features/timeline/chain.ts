/**
 * Hash chain of the event log.
 *
 * Owner: [J]. Each event stores the hash of the one before it, so an edited,
 * reordered or missing event is detectable by anyone who reads the log.
 *
 * What the hash covers (version 1): agreementId, seq, kind, summary, actorUid,
 * declaredAt and prevHash, in that order.
 *
 * What it leaves out, on purpose:
 *   - `certifiedAt`: the server stamps it when the event arrives, after the device
 *     already computed the hash offline. Including it would make every queued
 *     event impossible to hash on the phone.
 *   - `hash`: it is the output.
 *   - `id`: a storage key. `agreementId` and `seq` already identify the event.
 *
 * Verifying the chain alone cannot see events cut off from the end, or the last
 * event rewritten together with its own hash. Pass the agreement's `chainHead`
 * to verifyChain to close that gap.
 *
 * If the format ever changes, bump EVENT_HASH_VERSION and keep this serializer so
 * old events still verify.
 */
import { sha256Hex } from '@/features/agreements/contentHash';
import type { AgreementEvent } from '@/shared/types';
import type { ChainCheck } from './index';

export const EVENT_HASH_VERSION = 'cuadra.event.v1';

/** The fields of an event that feed its hash. */
export type EventHashInput = Pick<
  AgreementEvent,
  'agreementId' | 'seq' | 'kind' | 'summary' | 'actorUid' | 'declaredAt' | 'prevHash'
>;

export class EventHashError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EventHashError';
  }
}

const SHA256_HEX = /^[a-f0-9]{64}$/;

/** The exact string that gets hashed. Exported so tests can pin the format. */
export function canonicalizeEvent(input: EventHashInput): string {
  if (input.agreementId.length === 0) throw new EventHashError('agreementId is empty.');
  if (!Number.isSafeInteger(input.seq) || input.seq < 1) {
    throw new EventHashError('seq must be a positive integer.');
  }
  if (!Number.isSafeInteger(input.declaredAt) || input.declaredAt < 0) {
    throw new EventHashError('declaredAt must be a non-negative integer.');
  }
  if (input.prevHash !== null && !SHA256_HEX.test(input.prevHash)) {
    throw new EventHashError('prevHash must be null or a lowercase SHA-256 hex.');
  }
  const body = {
    agreementId: input.agreementId,
    seq: input.seq,
    kind: input.kind,
    summary: input.summary.normalize('NFC'),
    actorUid: input.actorUid,
    declaredAt: input.declaredAt,
    prevHash: input.prevHash,
  };
  return `${EVENT_HASH_VERSION}\n${JSON.stringify(body)}`;
}

export async function computeEventHash(input: EventHashInput): Promise<string> {
  return sha256Hex(canonicalizeEvent(input));
}

/**
 * Computes the chain fields for the next event. The caller reads `previous` from
 * the agreement's current head inside a transaction, so two devices writing at
 * the same time cannot both claim the same seq.
 */
export async function linkEvent(
  draft: Omit<EventHashInput, 'seq' | 'prevHash'>,
  previous: Pick<AgreementEvent, 'seq' | 'hash'> | null,
): Promise<Pick<AgreementEvent, 'seq' | 'prevHash' | 'hash'>> {
  const seq = previous === null ? 1 : previous.seq + 1;
  const prevHash = previous === null ? null : previous.hash;
  const hash = await computeEventHash({ ...draft, seq, prevHash });
  return { seq, prevHash, hash };
}

/**
 * Checks a whole log. `brokenAtSeq` is the first position where the chain does
 * not hold:
 *   - the seq of an event that was altered or does not link to its predecessor,
 *   - the seq that was expected but is missing (a gap, or the log not starting
 *     at 1),
 *   - the seq after the last event, when `chainHead` shows events were cut off.
 *
 * Events are checked in seq order, whatever order they arrive in. The log must
 * start at seq 1.
 */
export async function verifyChain(
  events: readonly AgreementEvent[],
  chainHead?: string | null,
): Promise<ChainCheck> {
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  const agreementId = ordered[0]?.agreementId;
  let expectedSeq = 1;
  let previousHash: string | null = null;

  for (const event of ordered) {
    if (event.seq !== expectedSeq) return { valid: false, brokenAtSeq: expectedSeq };
    if (event.agreementId !== agreementId) return { valid: false, brokenAtSeq: event.seq };
    if (event.prevHash !== previousHash) return { valid: false, brokenAtSeq: event.seq };
    let recomputed: string;
    try {
      recomputed = await computeEventHash(event);
    } catch {
      // A malformed field cannot be hashed, so the event cannot be trusted.
      return { valid: false, brokenAtSeq: event.seq };
    }
    if (recomputed !== event.hash) return { valid: false, brokenAtSeq: event.seq };
    previousHash = event.hash;
    expectedSeq += 1;
  }

  if (chainHead !== undefined && chainHead !== previousHash) {
    return { valid: false, brokenAtSeq: expectedSeq };
  }
  return { valid: true, brokenAtSeq: null };
}
