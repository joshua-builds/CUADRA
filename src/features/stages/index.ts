/**
 * Stages and simulated payments.
 *
 * Owner: [R]. No money moves anywhere in this product. Every payment is
 * simulated, and the interface says so on each screen that shows one. Shipping
 * real payments would require a licensed provider and a different compliance
 * posture entirely. See .kiro/steering/product-rules.md.
 *
 * For now the data lives in src/features/store/memory.ts. A stage change and its
 * event in the agreement's timeline are written in one step, so the stage, the
 * chain head and the log never disagree. If another write lands while the
 * event's hash is being computed, the change is decided again on the new state.
 * Moving to Firestore turns that step into a transaction.
 */
import type { AgreementEvent, Money, Stage, StageStatus } from '@/shared/types';
import { canTransitionStage, isTerminal, termsAreFrozen } from '@/shared/transitions';
import {
  AccessDeniedError,
  AgreementNotFoundError,
  IncompleteTermsError,
  TermsFrozenError,
} from '../agreements/errors';
import {
  commitStageChange,
  currentUser,
  getAgreement,
  getEvents,
  getStage,
  listStagesFor,
  now,
  onStagesChange,
  putStage,
  replaceStages,
  subscribeLive,
  wait,
} from '../store/memory';
import { linkEvent } from '../timeline/chain';
import { ChainConflictError, ChainInconsistentError } from '../timeline/errors';
import { AgreementNotActiveError, InvalidStageTransitionError, StageNotFoundError, StaleStageStatusError } from './errors';
import { assertStagePlan } from './validation';

export { canTransitionStage };
export { sumStages } from './sum';
export * from './errors';
export { MAX_STAGES, MIN_STAGES, StagePlanError, validateStagePlan } from './validation';
export type { StagePlanIssue, StagePlanResult } from './validation';

export interface StageInput {
  title: string;
  amount: Money;
  dueDate: string | null;
}

interface StageEventSpec {
  kind: AgreementEvent['kind'];
  /** One readable line, in Spanish. It is part of the event's hash. `order` starts at 0. */
  summary: (order: number) => string;
}

/**
 * The event each stage change leaves in the agreement's timeline. Only changes with
 * a kind in AgreementEvent are listed. The rest still change the stage but record
 * nothing, until the missing kinds are decided:
 *   pending -> in_progress, disputed -> in_progress, and every move to or out of
 *   disputed (pending, in_progress, delivered and paid -> disputed; disputed ->
 *   delivered and paid).
 */
const STAGE_EVENTS: Partial<Record<StageStatus, Partial<Record<StageStatus, StageEventSpec>>>> = {
  in_progress: {
    delivered: { kind: 'stage_delivered', summary: (order) => `Se entregó la etapa ${order + 1}.` },
  },
  delivered: {
    paid: {
      kind: 'stage_paid',
      summary: (order) => `Se registró el pago simulado de la etapa ${order + 1}.`,
    },
  },
};

/** The kind of event a stage change records, or null if it records none yet. */
export function stageEventKindFor(
  from: StageStatus,
  to: StageStatus,
): AgreementEvent['kind'] | null {
  return STAGE_EVENTS[from]?.[to]?.kind ?? null;
}

/** Attempts to write a change before giving up, for when writers keep colliding. */
const MAX_ATTEMPTS = 10;

/**
 * Stage amounts must sum to the agreement total, or the split is rejected.
 *
 * The total is the agreement's `terms.amount`. The plan replaces any earlier one,
 * and every stage starts as `pending`. Stages are numbered from 0 in `order`.
 *
 * Only the creator may plan, and only while the terms can still change: from the
 * signature on the split is fixed together with the total. Planning records no
 * event yet, because AgreementEvent has no kind for it.
 */
export async function planStages(agreementId: string, stages: StageInput[]): Promise<Stage[]> {
  const me = currentUser();
  await wait();

  const doc = getAgreement(agreementId);
  if (!doc || !doc.participantUids.includes(me.uid)) throw new AgreementNotFoundError(agreementId);
  if (doc.createdBy !== me.uid) throw new AccessDeniedError();
  if (termsAreFrozen(doc.status) || isTerminal(doc.status)) throw new TermsFrozenError(doc.status);
  if (doc.terms.amount === null) throw new IncompleteTermsError(['amount']);

  const valid = assertStagePlan(stages, doc.terms.amount);
  const planned: Stage[] = valid.map((stage, order) => ({
    id: `${agreementId}_stage_${order}`,
    agreementId,
    order,
    title: stage.title,
    amount: stage.amount,
    status: 'pending',
    dueDate: stage.dueDate,
    simulatedPaymentRef: null,
  }));
  replaceStages(agreementId, planned);
  return structuredClone(planned);
}

/**
 * Live list of an agreement's stages, in plan order. The first list arrives after
 * the simulated delay, then one follows each change. Returns the way to stop.
 */
export function subscribe(
  agreementId: string,
  onChange: (stages: readonly Stage[]) => void,
): () => void {
  const me = currentUser();
  const doc = getAgreement(agreementId);
  if (!doc || !doc.participantUids.includes(me.uid)) throw new AgreementNotFoundError(agreementId);
  return subscribeLive(
    (listener) => onStagesChange(agreementId, listener),
    () => listStagesFor(agreementId),
    onChange,
  );
}

/**
 * Moves a stage along its state machine.
 *
 * `from` is the status the caller saw. If the stored status differs, the call is
 * rejected, so two devices cannot both act on the same step. Stages only move
 * while the agreement is `active`. Any participant may do it: the rules do not
 * split the roles yet.
 *
 * Delivering and paying record an event in the same step. Paying here only marks
 * the stage: the "SIM-" reference is set by simulatePayment.
 */
export async function setStatus(
  stageId: string,
  from: StageStatus,
  to: StageStatus,
): Promise<Stage> {
  if (!canTransitionStage(from, to)) throw new InvalidStageTransitionError(from, to);
  const me = currentUser();
  const declaredAt = now();
  await wait();

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const stage = getStage(stageId);
    const doc = stage ? getAgreement(stage.agreementId) : undefined;
    if (!stage || !doc || !doc.participantUids.includes(me.uid)) {
      throw new StageNotFoundError(stageId);
    }
    if (stage.status !== from) throw new StaleStageStatusError(from, stage.status);
    if (doc.status !== 'active') throw new AgreementNotActiveError(doc.status);

    const nextStage: Stage = { ...stage, status: to };
    const spec = STAGE_EVENTS[from]?.[to];

    if (!spec) {
      // No event kind for this change yet: one synchronous step, no await.
      putStage(nextStage);
      return structuredClone(nextStage);
    }

    const last = getEvents(doc.id).at(-1) ?? null;
    if (doc.chainHead !== (last?.hash ?? null)) throw new ChainInconsistentError();
    const summary = spec.summary(stage.order);
    const link = await linkEvent(
      { agreementId: doc.id, kind: spec.kind, summary, actorUid: me.uid, declaredAt },
      last,
    );
    const certifiedAt = now();
    const nextDoc = { ...doc, chainHead: link.hash, updatedAt: certifiedAt };
    const event: AgreementEvent = {
      id: `evt_${link.seq}`,
      agreementId: doc.id,
      kind: spec.kind,
      summary,
      actorUid: me.uid,
      declaredAt,
      certifiedAt,
      ...link,
    };
    if (commitStageChange(doc, nextDoc, stage, nextStage, event)) return structuredClone(nextStage);
  }
  throw new ChainConflictError();
}

/** Records a fake settlement. Returns a reference prefixed "SIM-" so it can never
 *  be mistaken for a real transaction id in a log or a screenshot. */
export async function simulatePayment(_stageId: string): Promise<string> {
  throw new Error('Not implemented: .kiro/specs/stages-and-simulated-payments/tasks.md');
}
