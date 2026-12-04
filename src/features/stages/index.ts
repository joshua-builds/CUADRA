/**
 * Stages and simulated payments.
 *
 * Owner: [J]. No money moves anywhere in this product. Every payment is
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
import { roleSchema } from '@/shared/schemas';
import type { AgreementEvent, Money, Role, Stage, StageStatus } from '@/shared/types';
import { canTransitionStage, isTerminal, termsAreFrozen } from '@/shared/transitions';
import {
  AccessDeniedError,
  AgreementNotFoundError,
  IncompleteTermsError,
  InvalidAgreementInputError,
  TermsFrozenError,
} from '../agreements/errors';
import {
  commitPlan,
  commitStageChange,
  currentUser,
  getAgreement,
  getEvents,
  getStage,
  listStagesFor,
  now,
  onStagesChange,
  subscribeLive,
  wait,
} from '../store/memory';
import { linkEvent } from '../timeline/chain';
import { ChainConflictError, ChainInconsistentError } from '../timeline/errors';
import {
  AgreementNotActiveError,
  InvalidStageTransitionError,
  StageNotFoundError,
  StageRoleError,
  StaleStageStatusError,
  UseSimulatePaymentError,
} from './errors';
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

const STAGE_DISPUTED: StageEventSpec = {
  kind: 'stage_disputed',
  summary: (order) => `Se planteó un problema con la etapa ${order + 1}.`,
};
const STAGE_DISPUTE_RESOLVED: StageEventSpec = {
  kind: 'stage_dispute_resolved',
  summary: (order) => `Se resolvió el problema de la etapa ${order + 1}.`,
};

/**
 * The event each stage change leaves in the agreement's timeline. Every move the
 * stage state machine allows has one, so no stage change goes unrecorded. A test
 * walks STAGE_TRANSITIONS and fails if a move has no event, or if this table lists a
 * move the state machine does not allow.
 *
 * [R] Completed in this form: every allowed move was added to the table.
 */
const STAGE_EVENTS: Record<StageStatus, Partial<Record<StageStatus, StageEventSpec>>> = {
  pending: {
    in_progress: {
      kind: 'stage_started',
      summary: (order) => `Se empezó la etapa ${order + 1}.`,
    },
    disputed: STAGE_DISPUTED,
  },
  in_progress: {
    delivered: { kind: 'stage_delivered', summary: (order) => `Se entregó la etapa ${order + 1}.` },
    disputed: STAGE_DISPUTED,
  },
  delivered: {
    paid: {
      kind: 'stage_paid',
      summary: (order) => `Se registró el pago simulado de la etapa ${order + 1}.`,
    },
    disputed: STAGE_DISPUTED,
  },
  paid: { disputed: STAGE_DISPUTED },
  disputed: {
    in_progress: STAGE_DISPUTE_RESOLVED,
    delivered: STAGE_DISPUTE_RESOLVED,
    paid: STAGE_DISPUTE_RESOLVED,
  },
};

/** The kind of event a stage change records, or null if the move is not allowed. */
export function stageEventKindFor(
  from: StageStatus,
  to: StageStatus,
): AgreementEvent['kind'] | null {
  return STAGE_EVENTS[from][to]?.kind ?? null;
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
 * signature on the split is fixed together with the total.
 *
 * Planning records a `stages_planned` event in the same step as the plan, so a plan
 * never exists without its event and an event never exists without its plan. Each
 * new plan, including a replacement, adds one event. If anything fails, the earlier
 * plan stays as it was.
 */
export async function planStages(agreementId: string, stages: StageInput[]): Promise<Stage[]> {
  const me = currentUser();
  const declaredAt = now();
  await wait();

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const doc = getAgreement(agreementId);
    if (!doc || !doc.participantUids.includes(me.uid)) {
      throw new AgreementNotFoundError(agreementId);
    }
    if (doc.createdBy !== me.uid) throw new AccessDeniedError();
    if (termsAreFrozen(doc.status) || isTerminal(doc.status)) {
      throw new TermsFrozenError(doc.status);
    }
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

    const last = getEvents(agreementId).at(-1) ?? null;
    if (doc.chainHead !== (last?.hash ?? null)) throw new ChainInconsistentError();
    const summary =
      planned.length === 1 ? 'Se definió 1 etapa.' : `Se definieron ${planned.length} etapas.`;
    const link = await linkEvent(
      { agreementId, kind: 'stages_planned', summary, actorUid: me.uid, declaredAt },
      last,
    );
    const certifiedAt = now();
    const nextDoc = { ...doc, chainHead: link.hash, updatedAt: certifiedAt };
    const event: AgreementEvent = {
      id: `evt_${link.seq}`,
      agreementId,
      kind: 'stages_planned',
      summary,
      actorUid: me.uid,
      declaredAt,
      certifiedAt,
      ...link,
    };
    if (commitPlan(doc, nextDoc, planned, event)) return structuredClone(planned);
  }
  throw new ChainConflictError();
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
 * while the agreement is `active`.
 *
 * [R] `role` is the role of whoever acts. Only the provider may move a stage to
 * `delivered`. Any other role gets a StageRoleError, before anything is read or
 * written. The role is what the caller declares: this module cannot prove who is
 * calling, so the real check belongs in firestore.rules. Other moves (start,
 * dispute, resolve to `in_progress`) take either role.
 *
 * [R] It never moves a stage to `paid`, from `delivered` or from `disputed`: that
 * throws UseSimulatePaymentError. Paying is done by simulatePayment, so every paid
 * stage has its "SIM-" reference. A disputed stage is paid in two steps: resolve it
 * to `delivered` here, then pay it with simulatePayment.
 *
 * Every change records an event in the same step.
 */
export async function setStatus(
  stageId: string,
  from: StageStatus,
  to: StageStatus,
  role: Role,
): Promise<Stage> {
  if (!canTransitionStage(from, to)) throw new InvalidStageTransitionError(from, to);
  if (to === 'paid') throw new UseSimulatePaymentError(from);
  const spec = STAGE_EVENTS[from][to];
  // Every allowed move has an event. If one is missing, refuse rather than change the
  // stage without leaving a trace in the chain.
  if (!spec) throw new Error(`No event is defined for the stage change ${from} -> ${to}.`);
  assertRole(role, from, to);
  return moveStage(stageId, from, to, spec, false);
}

/**
 * [R] Pays a delivered stage with a simulated payment and returns its reference.
 *
 * Nothing is charged and no network is used. The reference starts with "SIM-" so it
 * can never be mistaken for a real transaction id in a log or a screenshot, and it
 * is made from the event's hash, so it is unique and ties the payment to the chain.
 * Only the client may pay (StageRoleError otherwise), and only a `delivered` stage
 * can be paid here (StaleStageStatusError otherwise). The stage becomes `paid`, the
 * reference is stored on it and a `stage_paid` event is recorded, all in one step.
 */
export async function simulatePayment(stageId: string, role: Role): Promise<string> {
  const spec = STAGE_EVENTS.delivered.paid;
  if (!spec) throw new Error('No event is defined for the stage change delivered -> paid.');
  assertRole(role, 'delivered', 'paid');
  const paid = await moveStage(stageId, 'delivered', 'paid', spec, true);
  if (paid.simulatedPaymentRef === null) throw new Error('A simulated payment needs a reference.');
  return paid.simulatedPaymentRef;
}

/** [R] The role each target status needs. Moves to other statuses take either role. */
const REQUIRED_ROLE: Partial<Record<StageStatus, Role>> = {
  delivered: 'provider',
  paid: 'client',
};

/** The role a stage change needs, or null when either role may make it. */
export function requiredRoleFor(from: StageStatus, to: StageStatus): Role | null {
  return canTransitionStage(from, to) ? (REQUIRED_ROLE[to] ?? null) : null;
}

function assertRole(role: Role, from: StageStatus, to: StageStatus): void {
  const parsed = roleSchema.safeParse(role);
  if (!parsed.success) throw new InvalidAgreementInputError(['role']);
  const required = REQUIRED_ROLE[to];
  if (required !== undefined && parsed.data !== required) {
    throw new StageRoleError(parsed.data, required, from, to);
  }
}

/**
 * [R] Writes one stage change and its event in one step. With `withPaymentRef` it also
 * sets the stage's simulated payment reference, made from the event's hash.
 */
async function moveStage(
  stageId: string,
  from: StageStatus,
  to: StageStatus,
  spec: StageEventSpec,
  withPaymentRef: boolean,
): Promise<Stage> {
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

    const last = getEvents(doc.id).at(-1) ?? null;
    if (doc.chainHead !== (last?.hash ?? null)) throw new ChainInconsistentError();
    const summary = spec.summary(stage.order);
    const link = await linkEvent(
      { agreementId: doc.id, kind: spec.kind, summary, actorUid: me.uid, declaredAt },
      last,
    );
    const nextStage: Stage = {
      ...stage,
      status: to,
      simulatedPaymentRef: withPaymentRef
        ? `SIM-${link.hash.slice(0, 12).toUpperCase()}`
        : stage.simulatedPaymentRef,
    };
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
