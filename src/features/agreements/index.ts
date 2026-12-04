/**
 * Agreement lifecycle.
 *
 * Owner: [R]. Every status change passes through assertTransition before it is
 * written, and the same table is enforced again in firestore.rules. The client
 * check is for a good error message; the rules check is the one that matters.
 *
 * For now the data lives in src/features/store/memory.ts. A change to an agreement
 * and its event in the timeline are written in one step, so the status, the
 * content hash and the chain head never disagree. If another write lands while
 * the event's hash is being computed, the change is decided again on the new
 * state. Moving to Firestore turns that step into a transaction.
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
  commitChange,
  commitNewAgreement,
  currentUser,
  getAgreement,
  getEvents,
  listAgreementsFor,
  newId,
  now,
  onStoreChange,
  subscribeLive,
  wait,
  type SessionUser,
} from '../store/memory';
import { linkEvent } from '../timeline/chain';
import { ChainConflictError, ChainInconsistentError } from '../timeline/errors';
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

interface EventSpec {
  kind: AgreementEvent['kind'];
  /** One readable line, in Spanish. It is part of the event's hash. */
  summary: string;
}

const CANCELLED: EventSpec = { kind: 'cancelled', summary: 'Se canceló el acuerdo.' };
const INVITE_SENT: EventSpec = { kind: 'invite_sent', summary: 'Se generó el link para la otra persona.' };
const DISPUTED: EventSpec = { kind: 'disputed', summary: 'Se planteó un problema con el acuerdo.' };

/**
 * The event each status change leaves in the log. Every move the state machine
 * allows has one, so no status change goes unrecorded. A test walks
 * AGREEMENT_TRANSITIONS and fails if a move has no event, or if this table lists a
 * move the state machine does not allow.
 *
 * [R] Completed in this form: every allowed move was added to the table.
 */
const TRANSITION_EVENTS: Record<AgreementStatus, Partial<Record<AgreementStatus, EventSpec>>> = {
  draft: {
    consented: { kind: 'consent_given', summary: 'Aceptó el aviso de datos.' },
    cancelled: CANCELLED,
  },
  consented: {
    recorded: { kind: 'recording_added', summary: 'Se guardó la grabación.' },
    cancelled: CANCELLED,
  },
  recorded: {
    in_review: { kind: 'review_started', summary: 'Se preparó el resumen para revisar.' },
    cancelled: CANCELLED,
  },
  in_review: {
    recorded: { kind: 'recording_restarted', summary: 'Se pidió grabar de nuevo.' },
    signed: { kind: 'signed', summary: 'Quien creó el acuerdo lo confirmó.' },
    cancelled: CANCELLED,
  },
  signed: { invited: INVITE_SENT, cancelled: CANCELLED },
  invited: {
    active: { kind: 'counterpart_confirmed', summary: 'La otra persona confirmó el acuerdo.' },
    declined: { kind: 'counterpart_declined', summary: 'La otra persona no aceptó el acuerdo.' },
    expired: { kind: 'invite_expired', summary: 'El link venció sin respuesta.' },
    cancelled: CANCELLED,
  },
  active: {
    completed: { kind: 'completed', summary: 'Se completó el acuerdo.' },
    disputed: DISPUTED,
  },
  disputed: {
    active: { kind: 'dispute_resolved', summary: 'Se resolvió el problema. El acuerdo sigue.' },
    completed: { kind: 'dispute_resolved', summary: 'Se resolvió el problema. El acuerdo quedó completo.' },
    cancelled: CANCELLED,
  },
  completed: { disputed: DISPUTED },
  expired: { invited: INVITE_SENT, cancelled: CANCELLED },
  declined: {},
  cancelled: {},
};

/** The kind of event a status change records, or null if the move is not allowed. */
export function eventKindFor(
  from: AgreementStatus,
  to: AgreementStatus,
): AgreementEvent['kind'] | null {
  return TRANSITION_EVENTS[from][to]?.kind ?? null;
}

interface Change {
  fields: Partial<Pick<Agreement, 'status' | 'terms' | 'contentHash'>>;
  event: EventSpec;
}
/** Attempts to write a change before giving up, for when writers keep colliding. */
const MAX_ATTEMPTS = 10;

/**
 * Applies a change to an agreement and records its event in the same step, so the
 * state and the chain never disagree.
 *
 * `decide` looks at the stored agreement and either throws to reject the change
 * or says what to write. Nothing is written when it throws. If something else
 * wrote to the agreement while the event's hash was being computed, the change is
 * decided again on the new state: a rule that held a moment ago may not hold now.
 */
async function applyChange(
  id: string,
  me: SessionUser,
  declaredAt: number,
  decide: (doc: Agreement) => Change,
): Promise<Agreement> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const doc = readMine(id, me.uid);
    const change = decide(doc);

    const last = getEvents(id).at(-1) ?? null;
    if (doc.chainHead !== (last?.hash ?? null)) throw new ChainInconsistentError();
    const link = await linkEvent(
      { agreementId: id, kind: change.event.kind, summary: change.event.summary, actorUid: me.uid, declaredAt },
      last,
    );
    const certifiedAt = now();
    const next: Agreement = { ...doc, ...change.fields, chainHead: link.hash, updatedAt: certifiedAt };
    const event: AgreementEvent = {
      id: `evt_${link.seq}`,
      agreementId: id,
      kind: change.event.kind,
      summary: change.event.summary,
      actorUid: me.uid,
      declaredAt,
      certifiedAt,
      ...link,
    };
    if (commitChange(doc, next, event)) return structuredClone(next);
  }
  throw new ChainConflictError();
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
    // Keyed by role (see types.ts): the counterpart joins by updating its own entry.
    participants: { [creator.role]: creator, [counterpart.role]: counterpart } as Agreement['participants'],
    participantUids: [me.uid],
    contentHash,
    chainHead: first.hash,
    declaredAt,
    certifiedAt,
    createdBy: me.uid,
    updatedAt: certifiedAt,
    consentId: null,
    inviteHash: null,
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
  const declaredAt = now();
  const valid = parseTerms(terms);
  const contentHash = await computeHash(valid);
  await wait();

  // The checks run on what is stored when the change lands, not on what was
  // there when the call started: a signature may have arrived meanwhile.
  return applyChange(id, me, declaredAt, (doc) => {
    if (doc.createdBy !== me.uid) throw new AccessDeniedError();
    if (termsAreFrozen(doc.status) || isTerminal(doc.status)) {
      throw new TermsFrozenError(doc.status);
    }
    return {
      fields: { terms: valid, contentHash },
      event: { kind: 'terms_corrected', summary: 'Se corrigió lo que dice el acuerdo.' },
    };
  });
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
  const spec = TRANSITION_EVENTS[from][to];
  // Every allowed move has an event. If one is missing, refuse rather than change the
  // status without leaving a trace in the chain.
  if (!spec) throw new Error(`No event is defined for the status change ${from} -> ${to}.`);
  const me = currentUser();
  const declaredAt = now();
  await wait();

  return applyChange(id, me, declaredAt, (doc) => {
    if (doc.status !== from) throw new StaleStatusError(from, doc.status);
    if (to === 'signed') {
      const signable = signableTermsSchema.safeParse(doc.terms);
      if (!signable.success) throw new IncompleteTermsError(pathsOf(signable.error));
    }
    return { fields: { status: to }, event: spec };
  });
}

/**
 * SHA-256 over the canonically serialised terms. Key order and number formatting
 * are fixed, otherwise the same agreement would hash differently on two phones.
 */
export async function computeContentHash(terms: DraftTerms): Promise<string> {
  return computeHash(terms);
}
