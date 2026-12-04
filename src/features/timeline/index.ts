/**
 * The append-only event log.
 *
 * Owner: [R]. Nothing is ever edited or deleted. A correction is a new event
 * that points at the old one, because a history that can be rewritten is not
 * evidence of anything.
 *
 * Each event stores the hash of its predecessor, so a gap or an alteration is
 * detectable by anyone reading the chain.
 *
 * The data lives in src/features/store/memory.ts for now. Appending reads the
 * head, computes the hash, and writes only if the head has not moved meanwhile,
 * retrying otherwise. Moving to Firestore turns that into a transaction on
 * `agreements/{id}.chainHead`.
 */
import { z } from 'zod';
import type { AgreementEvent } from '@/shared/types';
import {
  AccessDeniedError,
  AgreementNotFoundError,
  InvalidAgreementInputError,
} from '../agreements/errors';
import {
  commitEvent,
  currentUser,
  getAgreement,
  getEvents,
  listEventsFor,
  now,
  onEventsChange,
  subscribeLive,
  wait,
} from '../store/memory';
import { linkEvent } from './chain';
import { ChainConflictError, ChainInconsistentError } from './errors';

export * from './errors';

/** Every kind an event may have. A kind added to the type must be added here. */
const KIND_TABLE: Record<AgreementEvent['kind'], true> = {
  created: true,
  consent_given: true,
  recording_added: true,
  terms_corrected: true,
  signed: true,
  invite_sent: true,
  counterpart_confirmed: true,
  counterpart_declined: true,
  stage_delivered: true,
  stage_paid: true,
  disputed: true,
  note_added: true,
  // [R] Added so that every status change leaves an event.
  cancelled: true,
  completed: true,
  invite_expired: true,
  review_started: true,
  recording_restarted: true,
  dispute_resolved: true,
  stages_planned: true,
  stage_started: true,
  stage_disputed: true,
  stage_dispute_resolved: true,
  stage_fix_requested: true,
};

const appendInputSchema = z.object({
  agreementId: z.string().min(1),
  kind: z.custom<AgreementEvent['kind']>(
    (value) => typeof value === 'string' && Object.hasOwn(KIND_TABLE, value),
  ),
  // One readable line. It is hashed exactly as written, so it is not trimmed.
  summary: z
    .string()
    .max(500)
    .refine((value) => value.trim().length > 0),
  actorUid: z.string().min(1).nullable(),
  declaredAt: z.number().int().min(0),
});

/** Attempts to place an event before giving up, for when writers keep colliding. */
const MAX_ATTEMPTS = 10;

/**
 * Adds an event at the end of the agreement's log and returns it with its seq,
 * hashes and server time. The caller must take part in the agreement, and
 * `actorUid` must be the caller or null.
 */
export async function append(
  event: Omit<AgreementEvent, 'id' | 'seq' | 'hash' | 'prevHash' | 'certifiedAt'>,
): Promise<AgreementEvent> {
  const me = currentUser();
  const parsed = appendInputSchema.safeParse(event);
  if (!parsed.success) {
    const paths = parsed.error.issues.map((issue) => issue.path.join('.') || 'input');
    throw new InvalidAgreementInputError([...new Set(paths)]);
  }
  const draft = parsed.data;
  if (draft.actorUid !== null && draft.actorUid !== me.uid) throw new AccessDeniedError();

  await wait();

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const doc = getAgreement(draft.agreementId);
    if (!doc || !doc.participantUids.includes(me.uid)) {
      throw new AgreementNotFoundError(draft.agreementId);
    }
    const last = getEvents(draft.agreementId).at(-1) ?? null;
    if (doc.chainHead !== (last?.hash ?? null)) throw new ChainInconsistentError();

    const link = await linkEvent(draft, last);
    const stored: AgreementEvent = {
      id: `evt_${link.seq}`,
      ...draft,
      ...link,
      certifiedAt: now(),
    };
    if (commitEvent(stored, doc.chainHead)) return structuredClone(stored);
    // The head moved while the hash was being computed. Rebuild on the new head.
  }
  throw new ChainConflictError();
}

/**
 * Live log of one agreement, oldest first. The first list arrives after the
 * simulated delay, then one follows each change. Returns the way to stop.
 */
export function subscribe(
  agreementId: string,
  onChange: (events: readonly AgreementEvent[]) => void,
): () => void {
  const me = currentUser();
  const doc = getAgreement(agreementId);
  if (!doc || !doc.participantUids.includes(me.uid)) throw new AgreementNotFoundError(agreementId);
  return subscribeLive(
    (listener) => onEventsChange(agreementId, listener),
    () => listEventsFor(agreementId),
    onChange,
  );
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