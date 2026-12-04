/**
 * Agreement lifecycle.
 *
 * Owner: [J]. Every status change passes through assertTransition before it is
 * written, and the same table is enforced again in firestore.rules. The client
 * check is for a good error message; the rules check is the one that matters.
 *
 * For now the data lives in src/features/store/memory.ts. Each function does its
 * slow or async work first (hashing, the simulated delay) and then reads, checks
 * and writes in one synchronous step, so two calls cannot interleave halfway.
 * Moving to Firestore turns that step into a transaction.
 *
 * Writes follow firestore.rules: the creator edits terms, any participant may
 * change status along the table. Where the client is stricter than the rules, the
 * comment says so.
 */
import type { z } from 'zod';
import { draftTermsSchema, participantSchema, roleSchema, signableTermsSchema } from '@/shared/schemas';
import type {
  Agreement,
  AgreementEvent,
  AgreementStatus,
  DraftTerms,
  Participant,
  Role,
} from '@/shared/types';
import { assertTransition, isTerminal, termsAreFrozen } from '@/shared/transitions';
import {
  commitNewAgreement,
  currentUser,
  getAgreement,
  listAgreementsFor,
  newId,
  now,
  onStoreChange,
  putAgreement,
  subscribeLive,
  wait,
} from '../store/memory';
import { linkEvent } from '../timeline/chain';
import { computeContentHash as computeHash } from './contentHash';
import {
  AccessDeniedError,
  AgreementNotFoundError,
  IncompleteTermsError,
  InvalidAgreementInputError,
  StaleStatusError,
  TermsFrozenError,
} from './errors';

export * from './errors';

/** Line shown in the timeline for the first event. It is part of the event's hash. */
const CREATED_SUMMARY = 'Se creó el acuerdo.';

export interface CreateAgreementInput {
  terms: DraftTerms;
  creatorRole: Role;
  counterpartName: string;
}

function pathsOf(error: z.ZodError): string[] {
  return [...new Set(error.issues.map((issue) => issue.path.join('.') || 'input'))];
}

function parseTerms(terms: DraftTerms): DraftTerms {
  const parsed = draftTermsSchema.safeParse(terms);
  if (!parsed.success) throw new InvalidAgreementInputError(pathsOf(parsed.error));
  return parsed.data;
}

/** The stored agreement the current user takes part in. A stranger gets "not found". */
function readMine(id: string, uid: string): Agreement {
  const doc = getAgreement(id);
  if (!doc || !doc.participantUids.includes(uid)) throw new AgreementNotFoundError(id);
  return doc;
}

export async function create(input: CreateAgreementInput): Promise<Agreement> {
  const me = currentUser();
  const declaredAt = now();

  const role = roleSchema.safeParse(input.creatorRole);
  const counterpartName = participantSchema.shape.displayName.safeParse(input.counterpartName);
  const terms = draftTermsSchema.safeParse(input.terms);
  const bad = [
    ...(role.success ? [] : ['creatorRole']),
    ...(counterpartName.success ? [] : ['counterpartName']),
    ...(terms.success ? [] : pathsOf(terms.error)),
  ];
  if (!role.success || !counterpartName.success || !terms.success) {
    throw new InvalidAgreementInputError(bad);
  }

  const id = newId();
  const contentHash = await computeHash(terms.data);
  // The first event is built before the write so the agreement and its chain land
  // together: the log starts at seq 1 and the head points at it.
  const first = await linkEvent(
    { agreementId: id, kind: 'created', summary: CREATED_SUMMARY, actorUid: me.uid, declaredAt },
    null,
  );
  await wait();

  // Until the creator signs, nobody holds more than the weakest proof level. The
  // type has no "none", so confirmedAt stays null to say nobody has confirmed yet.
  const creator: Participant = {
    uid: me.uid,
    role: role.data,
    displayName: me.displayName,
    phoneHash: null,
    proofLevel: 'confirmed',
    confirmedAt: null,
  };
  const counterpart: Participant = {
    uid: null,
    role: role.data === 'provider' ? 'client' : 'provider',
    displayName: counterpartName.data,
    phoneHash: null,
    proofLevel: 'confirmed',
    confirmedAt: null,
  };

  // The store plays the server here: certifiedAt is stamped when the write lands.
  const certifiedAt = now();
  const doc: Agreement = {
    id,
    status: 'draft',
    terms: terms.data,
    participants: [creator, counterpart],
    participantUids: [me.uid],
    contentHash,
    chainHead: first.hash,
    declaredAt,
    certifiedAt,
    createdBy: me.uid,
    updatedAt: certifiedAt,
  };
  const createdEvent: AgreementEvent = {
    id: `evt_${first.seq}`,
    agreementId: id,
    kind: 'created',
    summary: CREATED_SUMMARY,
    actorUid: me.uid,
    declaredAt,
    certifiedAt,
    ...first,
  };
  commitNewAgreement(doc, createdEvent);
  return structuredClone(doc);
}

/** Null when the agreement does not exist or the current user is not part of it. */
export async function get(id: string): Promise<Agreement | null> {
  const me = currentUser();
  await wait();
  const doc = getAgreement(id);
  if (!doc || !doc.participantUids.includes(me.uid)) return null;
  return structuredClone(doc);
}

/**
 * Live list for the Home screen, newest first. The first list arrives after the
 * simulated delay, then one follows each change. Returns the way to stop.
 *
 * A throw inside `onChange` is not caught here: it surfaces as an uncaught error
 * so a broken screen is noticed, and it does not stop other listeners.
 */
export function subscribeToMine(
  uid: string,
  onChange: (agreements: readonly Agreement[]) => void,
): () => void {
  const me = currentUser();
  if (uid !== me.uid) throw new AccessDeniedError();

  return subscribeLive(onStoreChange, () => listAgreementsFor(uid), onChange);
}

/**
 * Replaces the terms and recomputes the content hash.
 *
 * Only the creator may do it (the rules allow any participant, this is stricter).
 * Rejected once the terms are frozen, which is from the signature on, and also
 * when the agreement is closed as cancelled: that record is kept as evidence.
 */
export async function updateTerms(id: string, terms: DraftTerms): Promise<Agreement> {
  const me = currentUser();
  const valid = parseTerms(terms);
  const contentHash = await computeHash(valid);
  await wait();

  // Read after the awaits: a signature may have landed while the hash was computed.
  const doc = readMine(id, me.uid);
  if (doc.createdBy !== me.uid) throw new AccessDeniedError();
  if (termsAreFrozen(doc.status) || isTerminal(doc.status)) throw new TermsFrozenError(doc.status);

  const next: Agreement = { ...doc, terms: valid, contentHash, updatedAt: now() };
  putAgreement(next);
  return structuredClone(next);
}

/**
 * Moves an agreement along the state machine.
 *
 * `from` is the status the caller saw. If the stored status differs, the call is
 * rejected, so two devices cannot both act on the same step.
 * Reaching `signed` also needs the amount and the deadline to be filled in.
 */
export async function transition(
  id: string,
  from: AgreementStatus,
  to: AgreementStatus,
): Promise<Agreement> {
  assertTransition(from, to);
  const me = currentUser();
  await wait();

  const doc = readMine(id, me.uid);
  if (doc.status !== from) throw new StaleStatusError(from, doc.status);
  if (to === 'signed') {
    const signable = signableTermsSchema.safeParse(doc.terms);
    if (!signable.success) throw new IncompleteTermsError(pathsOf(signable.error));
  }

  const next: Agreement = { ...doc, status: to, updatedAt: now() };
  putAgreement(next);
  return structuredClone(next);
}

/**
 * SHA-256 over the canonically serialised terms. Key order and number formatting
 * are fixed, otherwise the same agreement would hash differently on two phones.
 */
export async function computeContentHash(terms: DraftTerms): Promise<string> {
  return computeHash(terms);
}
