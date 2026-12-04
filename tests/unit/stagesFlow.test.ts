import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as agreements from '@/features/agreements';
import {
  AccessDeniedError,
  AgreementNotFoundError,
  IncompleteTermsError,
  TermsFrozenError,
  computeContentHash,
} from '@/features/agreements';
import * as stages from '@/features/stages';
import {
  AgreementNotActiveError,
  InvalidStageTransitionError,
  StageNotFoundError,
  StagePlanError,
  StaleStageStatusError,
  stageEventKindFor,
  sumStages,
  type StageInput,
} from '@/features/stages';
import {
  NotSignedInError,
  resetStore,
  seedAgreements,
  seedStages,
  setClock,
  setCurrentUser,
  setLatency,
} from '@/features/store/memory';
import * as timeline from '@/features/timeline';
import { AGREEMENT_TRANSITIONS, STAGE_TRANSITIONS, canTransitionStage } from '@/shared/transitions';
import type {
  Agreement,
  AgreementEvent,
  AgreementStatus,
  DraftTerms,
  Money,
  Stage,
  StageStatus,
} from '@/shared/types';

const CREATOR = { uid: 'creator-uid', displayName: 'Rosa Quispe' };
const COUNTERPART = { uid: 'counterpart-uid', displayName: 'Carlos Rojas' };
const STRANGER = { uid: 'stranger-uid', displayName: 'Otra Persona' };

const TOTAL: Money = { minorUnits: 300_000, currency: 'PEN' };
const terms: DraftTerms = {
  what: 'Construir un muro de ladrillo',
  amount: TOTAL,
  deadline: '2026-01-31',
  includes: [],
  excludes: [],
  place: null,
};
const pen = (minorUnits: number): Money => ({ minorUnits, currency: 'PEN' });
const plan: StageInput[] = [
  { title: 'Cimientos', amount: pen(100_000), dueDate: '2026-01-10' },
  { title: 'Levantar el muro', amount: pen(120_000), dueDate: '2026-01-20' },
  { title: 'Acabado', amount: pen(80_000), dueDate: null },
];

const ALL_STAGE_STATUSES = Object.keys(STAGE_TRANSITIONS) as StageStatus[];
const ALL_AGREEMENT_STATUSES = Object.keys(AGREEMENT_TRANSITIONS) as AgreementStatus[];

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function readLog(agreementId: string): Promise<readonly AgreementEvent[]> {
  return new Promise((resolve) => {
    const stop = timeline.subscribe(agreementId, (events) => {
      stop();
      resolve(events);
    });
  });
}

function readStages(agreementId: string): Promise<readonly Stage[]> {
  return new Promise((resolve) => {
    const stop = stages.subscribe(agreementId, (list) => {
      stop();
      resolve(list);
    });
  });
}

async function snapshot(agreementId: string) {
  return {
    doc: (await agreements.get(agreementId))!,
    log: await readLog(agreementId),
    stages: await readStages(agreementId),
  };
}

async function expectValidChain(agreementId: string) {
  const { doc, log } = await snapshot(agreementId);
  expect(await timeline.verifyChain(log, doc.chainHead)).toEqual({ valid: true, brokenAtSeq: null });
  expect(doc.chainHead).toBe(log.at(-1)?.hash);
}

/** Creator path from draft to active, through the real transitions. */
async function walkToActive(id: string): Promise<void> {
  const path: AgreementStatus[] = [
    'draft', 'consented', 'recorded', 'in_review', 'signed', 'invited', 'active',
  ];
  for (let i = 0; i < path.length - 1; i += 1) {
    await agreements.transition(id, path[i]!, path[i + 1]!);
  }
}

/** An agreement created through the API, planned, and active. */
async function activeAgreementWithPlan() {
  const doc = await agreements.create({
    terms,
    creatorRole: 'provider',
    counterpartName: 'Carlos Rojas',
  });
  const planned = await stages.planStages(doc.id, plan);
  await walkToActive(doc.id);
  return { doc, planned };
}

async function seededAgreement(
  status: AgreementStatus,
  extra: Partial<Agreement> = {},
): Promise<Agreement> {
  const doc: Agreement = {
    id: `agr_seed_${Math.random().toString(36).slice(2)}`,
    status,
    terms,
    participants: [
      {
        uid: CREATOR.uid,
        role: 'provider',
        displayName: CREATOR.displayName,
        phoneHash: null,
        proofLevel: 'confirmed',
        confirmedAt: null,
      },
      {
        uid: null,
        role: 'client',
        displayName: 'Carlos Rojas',
        phoneHash: null,
        proofLevel: 'confirmed',
        confirmedAt: null,
      },
    ],
    participantUids: [CREATOR.uid, COUNTERPART.uid],
    contentHash: await computeContentHash(terms),
    chainHead: null,
    declaredAt: 1_700_000_000_000,
    certifiedAt: 1_700_000_000_500,
    createdBy: CREATOR.uid,
    updatedAt: 1_700_000_000_500,
    ...extra,
  };
  seedAgreements([doc]);
  return doc;
}

function seededStage(agreementId: string, status: StageStatus, order = 0): Stage {
  const stage: Stage = {
    id: `${agreementId}_stage_${order}`,
    agreementId,
    order,
    title: 'Cimientos',
    amount: pen(100_000),
    status,
    dueDate: null,
    simulatedPaymentRef: null,
  };
  seedStages([stage]);
  return stage;
}

let tick = 0;

beforeEach(() => {
  resetStore();
  setLatency(0, 0);
  tick = 1_800_000_000_000;
  setClock(() => (tick += 1_000));
  setCurrentUser(CREATOR);
});

afterEach(() => {
  resetStore();
});

describe('planStages', () => {
  async function draft(termsOverride: DraftTerms = terms) {
    return agreements.create({
      terms: termsOverride,
      creatorRole: 'provider',
      counterpartName: 'Carlos Rojas',
    });
  }

  it('turns the plan into pending stages numbered from 0', async () => {
    const doc = await draft();
    const planned = await stages.planStages(doc.id, plan);

    expect(planned.map((s) => s.order)).toEqual([0, 1, 2]);
    expect(planned.map((s) => s.title)).toEqual(['Cimientos', 'Levantar el muro', 'Acabado']);
    expect(planned.every((s) => s.status === 'pending')).toBe(true);
    expect(planned.every((s) => s.simulatedPaymentRef === null)).toBe(true);
    expect(planned.every((s) => s.agreementId === doc.id)).toBe(true);
    expect(new Set(planned.map((s) => s.id)).size).toBe(3);
    expect(planned.map((s) => s.dueDate)).toEqual(['2026-01-10', '2026-01-20', null]);
  });

  it('adds up to the total of the agreement', async () => {
    const doc = await draft();
    const planned = await stages.planStages(doc.id, plan);
    expect(sumStages(planned)).toEqual(doc.terms.amount);
  });

  it('shows the stages to subscribers, in order', async () => {
    const doc = await draft();
    await stages.planStages(doc.id, plan);
    expect((await readStages(doc.id)).map((s) => s.order)).toEqual([0, 1, 2]);
  });

  it('replaces an earlier plan', async () => {
    const doc = await draft();
    await stages.planStages(doc.id, plan);
    const second = [{ title: 'Todo junto', amount: pen(300_000), dueDate: null }];
    await stages.planStages(doc.id, second);
    const stored = await readStages(doc.id);
    expect(stored.map((s) => s.title)).toEqual(['Todo junto']);
  });

  it('trims titles', async () => {
    const doc = await draft();
    const planned = await stages.planStages(doc.id, [
      { title: '  Todo junto  ', amount: pen(300_000), dueDate: null },
    ]);
    expect(planned[0]?.title).toBe('Todo junto');
  });

  it('hands out copies', async () => {
    const doc = await draft();
    const planned = await stages.planStages(doc.id, plan);
    (planned[0] as { title: string }).title = 'Cambiado desde afuera';
    expect((await readStages(doc.id))[0]?.title).toBe('Cimientos');
  });

  it('is allowed in every status where the terms can still change', async () => {
    for (const status of ['draft', 'consented', 'recorded', 'in_review'] as const) {
      const doc = await seededAgreement(status);
      const planned = await stages.planStages(doc.id, plan);
      expect(planned, status).toHaveLength(3);
    }
  });

  it('leaves the agreement and its chain untouched, because no event kind exists for it', async () => {
    const doc = await draft();
    const before = await snapshot(doc.id);
    await stages.planStages(doc.id, plan);
    const after = await snapshot(doc.id);
    expect(after.doc).toEqual(before.doc);
    expect(after.log).toEqual(before.log);
  });

  describe('rejections', () => {
    async function expectNothingPlanned(id: string, attempt: () => Promise<unknown>, error: unknown) {
      const before = await snapshot(id);
      await expect(attempt()).rejects.toBeInstanceOf(error as new (...args: never[]) => Error);
      const after = await snapshot(id);
      expect(after.stages).toEqual(before.stages);
      expect(after.doc).toEqual(before.doc);
      expect(after.log).toEqual(before.log);
    }

    it('rejects stages that do not add up, and reports the numbers', async () => {
      const doc = await draft();
      const short = [{ title: 'Una', amount: pen(100_000), dueDate: null }];
      await expectNothingPlanned(doc.id, () => stages.planStages(doc.id, short), StagePlanError);
      await expect(stages.planStages(doc.id, short)).rejects.toMatchObject({
        issues: [{ code: 'sum_mismatch', expected: 300_000, actual: 100_000 }],
      });
    });

    it('keeps the earlier plan when a new one is rejected', async () => {
      const doc = await draft();
      await stages.planStages(doc.id, plan);
      const bad = [{ title: 'Una', amount: pen(1), dueDate: null }];
      await expectNothingPlanned(doc.id, () => stages.planStages(doc.id, bad), StagePlanError);
      expect(await readStages(doc.id)).toHaveLength(3);
    });

    it('rejects an empty plan, too many stages, a zero amount and another currency', async () => {
      const doc = await draft();
      const tooMany = Array.from({ length: 11 }, () => ({ title: 'E', amount: pen(1), dueDate: null }));
      const bad: StageInput[][] = [
        [],
        tooMany,
        [{ title: 'Una', amount: pen(0), dueDate: null }, { title: 'Dos', amount: pen(300_000), dueDate: null }],
        [{ title: 'Una', amount: { minorUnits: 300_000, currency: 'USD' }, dueDate: null }],
      ];
      for (const candidate of bad) {
        await expectNothingPlanned(doc.id, () => stages.planStages(doc.id, candidate), StagePlanError);
      }
    });

    it('rejects when the agreement has no amount yet', async () => {
      const doc = await draft({ ...terms, amount: null });
      await expectNothingPlanned(doc.id, () => stages.planStages(doc.id, plan), IncompleteTermsError);
      await expect(stages.planStages(doc.id, plan)).rejects.toMatchObject({ missing: ['amount'] });
    });

    it('rejects once the terms are frozen or the agreement is closed', async () => {
      for (const status of ['signed', 'invited', 'active', 'declined', 'cancelled'] as const) {
        const doc = await seededAgreement(status);
        await expectNothingPlanned(doc.id, () => stages.planStages(doc.id, plan), TermsFrozenError);
      }
    });

    it('rejects the counterpart, who did not create the agreement', async () => {
      const doc = await seededAgreement('draft');
      setCurrentUser(COUNTERPART);
      await expectNothingPlanned(doc.id, () => stages.planStages(doc.id, plan), AccessDeniedError);
    });

    it('treats a stranger and an unknown id as not found', async () => {
      const doc = await seededAgreement('draft');
      setCurrentUser(STRANGER);
      await expect(stages.planStages(doc.id, plan)).rejects.toBeInstanceOf(AgreementNotFoundError);
      await expect(stages.planStages('agr_nope', plan)).rejects.toBeInstanceOf(AgreementNotFoundError);
    });

    it('needs a signed-in user', async () => {
      setCurrentUser(null);
      await expect(stages.planStages('x', plan)).rejects.toBeInstanceOf(NotSignedInError);
    });
  });
});

describe('subscribe', () => {
  it('delivers an empty list first, then the plan, then each stage change', async () => {
    const { doc } = await (async () => {
      const created = await agreements.create({
        terms,
        creatorRole: 'provider',
        counterpartName: 'Carlos Rojas',
      });
      return { doc: created };
    })();
    const seen: string[][] = [];
    const stop = stages.subscribe(doc.id, (list) => seen.push(list.map((s) => s.status)));
    await flush();
    const planned = await stages.planStages(doc.id, plan);
    await flush();
    await walkToActive(doc.id);
    await flush();
    await stages.setStatus(planned[0]!.id, 'pending', 'in_progress');
    await flush();
    stop();

    expect(seen[0]).toEqual([]);
    expect(seen[1]).toEqual(['pending', 'pending', 'pending']);
    expect(seen.at(-1)).toEqual(['in_progress', 'pending', 'pending']);
  });

  it('does not wake up for another agreement', async () => {
    const mine = await seededAgreement('draft');
    const other = await seededAgreement('draft');
    const seen: number[] = [];
    const stop = stages.subscribe(mine.id, (list) => seen.push(list.length));
    await flush();
    await stages.planStages(other.id, plan);
    await flush();
    stop();
    expect(seen).toEqual([0]);
  });

  it('stops delivering after unsubscribe, and delivers nothing if stopped at once', async () => {
    const doc = await seededAgreement('draft');
    const seen: number[] = [];
    const stop = stages.subscribe(doc.id, (list) => seen.push(list.length));
    await flush();
    stop();
    await stages.planStages(doc.id, plan);
    await flush();
    expect(seen).toEqual([0]);

    const later: number[] = [];
    stages.subscribe(doc.id, (list) => later.push(list.length))();
    await flush();
    expect(later).toEqual([]);
  });

  it('refuses an unknown agreement and a stranger', async () => {
    const doc = await seededAgreement('draft');
    expect(() => stages.subscribe('agr_nope', () => undefined)).toThrow(AgreementNotFoundError);
    setCurrentUser(STRANGER);
    expect(() => stages.subscribe(doc.id, () => undefined)).toThrow(AgreementNotFoundError);
  });

  it('needs a signed-in user', () => {
    setCurrentUser(null);
    expect(() => stages.subscribe('x', () => undefined)).toThrow(NotSignedInError);
  });
});

describe('setStatus: the happy path', () => {
  it('delivers and pays a stage, records both events, and the chain verifies against chainHead', async () => {
    const { doc, planned } = await activeAgreementWithPlan();
    const id = planned[0]!.id;
    const eventsBefore = (await readLog(doc.id)).length;

    expect((await stages.setStatus(id, 'pending', 'in_progress')).status).toBe('in_progress');
    expect((await stages.setStatus(id, 'in_progress', 'delivered')).status).toBe('delivered');
    expect((await stages.setStatus(id, 'delivered', 'paid')).status).toBe('paid');

    const { doc: stored, log, stages: list } = await snapshot(doc.id);
    expect(list[0]?.status).toBe('paid');
    expect(log.slice(eventsBefore).map((e) => e.kind)).toEqual(['stage_delivered', 'stage_paid']);
    expect(stored.chainHead).toBe(log.at(-1)?.hash);
    await expectValidChain(doc.id);
  });

  it('writes a readable line that names the stage and says the payment is simulated', async () => {
    const { doc, planned } = await activeAgreementWithPlan();
    const id = planned[1]!.id;
    await stages.setStatus(id, 'pending', 'in_progress');
    await stages.setStatus(id, 'in_progress', 'delivered');
    await stages.setStatus(id, 'delivered', 'paid');

    const summaries = (await readLog(doc.id)).slice(-2).map((e) => e.summary);
    expect(summaries).toEqual([
      'Se entregó la etapa 2.',
      'Se registró el pago simulado de la etapa 2.',
    ]);
    for (const summary of summaries) {
      expect(summary).not.toMatch(/contrato|firma|validez|hash|blockchain/i);
    }
  });

  it('writes the stage and the event as one step', async () => {
    const { doc, planned } = await activeAgreementWithPlan();
    const id = planned[0]!.id;
    await stages.setStatus(id, 'pending', 'in_progress');
    const before = await snapshot(doc.id);
    await stages.setStatus(id, 'in_progress', 'delivered');
    const after = await snapshot(doc.id);

    const event = after.log.at(-1)!;
    expect(event).toMatchObject({
      kind: 'stage_delivered',
      actorUid: CREATOR.uid,
      seq: before.log.length + 1,
      prevHash: before.doc.chainHead,
    });
    expect(after.doc.chainHead).toBe(event.hash);
    expect(after.doc.updatedAt).toBe(event.certifiedAt);
    expect(event.certifiedAt!).toBeGreaterThan(event.declaredAt);
    expect(after.stages[0]?.status).toBe('delivered');
  });

  it('leaves the agreement status and content hash alone', async () => {
    const { doc, planned } = await activeAgreementWithPlan();
    const id = planned[0]!.id;
    await stages.setStatus(id, 'pending', 'in_progress');
    await stages.setStatus(id, 'in_progress', 'delivered');
    const stored = (await agreements.get(doc.id))!;
    expect(stored.status).toBe('active');
    expect(stored.contentHash).toBe(doc.contentHash);
  });

  it('keeps stages independent of each other', async () => {
    const { doc, planned } = await activeAgreementWithPlan();
    await stages.setStatus(planned[1]!.id, 'pending', 'in_progress');
    expect((await readStages(doc.id)).map((s) => s.status)).toEqual([
      'pending',
      'in_progress',
      'pending',
    ]);
  });

  it('lets the counterpart pay, and records them as the actor', async () => {
    const doc = await seededAgreement('active');
    const stage = seededStage(doc.id, 'delivered');
    setCurrentUser(COUNTERPART);
    await stages.setStatus(stage.id, 'delivered', 'paid');
    const log = await readLog(doc.id);
    expect(log[0]).toMatchObject({ kind: 'stage_paid', actorUid: COUNTERPART.uid });
    await expectValidChain(doc.id);
  });

  it('does not set a payment reference, which simulatePayment owns', async () => {
    const doc = await seededAgreement('active');
    const stage = seededStage(doc.id, 'delivered');
    const paid = await stages.setStatus(stage.id, 'delivered', 'paid');
    expect(paid.simulatedPaymentRef).toBeNull();
  });
});

describe('setStatus: which changes record an event', () => {
  const recorded: [StageStatus, StageStatus, AgreementEvent['kind']][] = [
    ['in_progress', 'delivered', 'stage_delivered'],
    ['delivered', 'paid', 'stage_paid'],
  ];

  it('records the expected kind and agrees with stageEventKindFor', async () => {
    for (const [from, to, kind] of recorded) {
      const doc = await seededAgreement('active');
      const stage = seededStage(doc.id, from);
      await stages.setStatus(stage.id, from, to);
      expect((await readLog(doc.id)).map((e) => e.kind), `${from} -> ${to}`).toEqual([kind]);
      expect(stageEventKindFor(from, to)).toBe(kind);
      await expectValidChain(doc.id);
    }
  });

  // KNOWN GAP. These changes are allowed but write no event, because AgreementEvent
  // has no kind that clearly fits them. When one is decided, move the change to
  // `recorded` above and this test fails until the list is updated.
  it('lists the changes that still record nothing', () => {
    const unrecorded: string[] = [];
    for (const from of ALL_STAGE_STATUSES) {
      for (const to of ALL_STAGE_STATUSES) {
        if (canTransitionStage(from, to) && stageEventKindFor(from, to) === null) {
          unrecorded.push(`${from} -> ${to}`);
        }
      }
    }
    expect(unrecorded.sort()).toEqual(
      [
        'pending -> in_progress',
        'pending -> disputed',
        'in_progress -> disputed',
        'delivered -> disputed',
        'paid -> disputed',
        'disputed -> in_progress',
        'disputed -> delivered',
        'disputed -> paid',
      ].sort(),
    );
  });

  it('still changes the stage for those, without touching the chain', async () => {
    const doc = await seededAgreement('active');
    const stage = seededStage(doc.id, 'pending');
    await stages.setStatus(stage.id, 'pending', 'disputed');
    const after = await snapshot(doc.id);
    expect(after.stages[0]?.status).toBe('disputed');
    expect(after.log).toEqual([]);
    expect(after.doc.chainHead).toBeNull();
  });
});

describe('setStatus: rejections record nothing', () => {
  async function expectNothingRecorded(
    agreementId: string,
    attempt: () => Promise<unknown>,
    error: new (...args: never[]) => Error,
  ) {
    const before = await snapshot(agreementId);
    await expect(attempt()).rejects.toBeInstanceOf(error);
    const after = await snapshot(agreementId);
    expect(after.log).toEqual(before.log);
    expect(after.doc).toEqual(before.doc);
    expect(after.stages).toEqual(before.stages);
  }

  it('rejects every stage move the state machine does not allow', async () => {
    for (const from of ALL_STAGE_STATUSES) {
      const doc = await seededAgreement('active');
      const stage = seededStage(doc.id, from);
      for (const to of ALL_STAGE_STATUSES) {
        if (canTransitionStage(from, to)) continue;
        await expectNothingRecorded(
          doc.id,
          () => stages.setStatus(stage.id, from, to),
          InvalidStageTransitionError,
        );
      }
    }
  });

  it('checks the state machine before looking anything up', async () => {
    await expect(stages.setStatus('nope', 'pending', 'paid')).rejects.toBeInstanceOf(
      InvalidStageTransitionError,
    );
  });

  it('rejects a call that acts on an outdated status', async () => {
    const doc = await seededAgreement('active');
    const stage = seededStage(doc.id, 'delivered');
    await expectNothingRecorded(
      doc.id,
      () => stages.setStatus(stage.id, 'in_progress', 'delivered'),
      StaleStageStatusError,
    );
    await expect(stages.setStatus(stage.id, 'in_progress', 'delivered')).rejects.toMatchObject({
      expected: 'in_progress',
      actual: 'delivered',
    });
  });

  it('rejects while the agreement is not active', async () => {
    for (const status of ALL_AGREEMENT_STATUSES.filter((s) => s !== 'active')) {
      const doc = await seededAgreement(status);
      const stage = seededStage(doc.id, 'in_progress');
      await expectNothingRecorded(
        doc.id,
        () => stages.setStatus(stage.id, 'in_progress', 'delivered'),
        AgreementNotActiveError,
      );
    }
  });

  it('reports which status blocked it', async () => {
    const doc = await seededAgreement('disputed');
    const stage = seededStage(doc.id, 'in_progress');
    await expect(stages.setStatus(stage.id, 'in_progress', 'delivered')).rejects.toMatchObject({
      status: 'disputed',
    });
  });

  it('treats an unknown stage as not found', async () => {
    await expect(stages.setStatus('nope', 'pending', 'in_progress')).rejects.toBeInstanceOf(
      StageNotFoundError,
    );
  });

  it('treats a stranger as if the stage did not exist', async () => {
    const doc = await seededAgreement('active');
    const stage = seededStage(doc.id, 'in_progress');
    const before = await snapshot(doc.id);
    setCurrentUser(STRANGER);
    await expect(stages.setStatus(stage.id, 'in_progress', 'delivered')).rejects.toBeInstanceOf(
      StageNotFoundError,
    );
    setCurrentUser(CREATOR);
    expect(await snapshot(doc.id)).toEqual(before);
  });

  it('on an agreement whose chainHead does not match its log', async () => {
    const doc = await seededAgreement('active', { chainHead: 'a'.repeat(64) });
    const stage = seededStage(doc.id, 'in_progress');
    await expectNothingRecorded(
      doc.id,
      () => stages.setStatus(stage.id, 'in_progress', 'delivered'),
      timeline.ChainInconsistentError,
    );
  });

  it('needs a signed-in user', async () => {
    setCurrentUser(null);
    await expect(stages.setStatus('x', 'pending', 'in_progress')).rejects.toBeInstanceOf(
      NotSignedInError,
    );
  });
});

describe('setStatus: writers at the same time', () => {
  it('lets only one of two identical deliveries through, and records it once', async () => {
    const doc = await seededAgreement('active');
    const stage = seededStage(doc.id, 'in_progress');
    const results = await Promise.allSettled([
      stages.setStatus(stage.id, 'in_progress', 'delivered'),
      stages.setStatus(stage.id, 'in_progress', 'delivered'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((r) => r.status === 'rejected');
    expect(failed && 'reason' in failed && failed.reason).toBeInstanceOf(StaleStageStatusError);
    expect((await readLog(doc.id)).map((e) => e.kind)).toEqual(['stage_delivered']);
    await expectValidChain(doc.id);
  });

  it('keeps one valid chain when two different stages are delivered together', async () => {
    const doc = await seededAgreement('active');
    const a = seededStage(doc.id, 'in_progress', 0);
    const b = seededStage(doc.id, 'in_progress', 1);
    await Promise.all([
      stages.setStatus(a.id, 'in_progress', 'delivered'),
      stages.setStatus(b.id, 'in_progress', 'delivered'),
    ]);
    const { log, stages: list } = await snapshot(doc.id);
    expect(log.map((e) => e.seq)).toEqual([1, 2]);
    expect(list.map((s) => s.status)).toEqual(['delivered', 'delivered']);
    await expectValidChain(doc.id);
  });

  it('keeps one valid chain when a delivery races a timeline note', async () => {
    const doc = await seededAgreement('active');
    const stage = seededStage(doc.id, 'in_progress');
    await Promise.all([
      stages.setStatus(stage.id, 'in_progress', 'delivered'),
      timeline.append({
        agreementId: doc.id,
        kind: 'note_added',
        summary: 'Una aclaración.',
        actorUid: CREATOR.uid,
        declaredAt: 1_800_000_000_000,
      }),
    ]);
    expect((await readLog(doc.id)).map((e) => e.kind).sort()).toEqual(['note_added', 'stage_delivered']);
    await expectValidChain(doc.id);
  });

  it('never records a delivery after the agreement stopped being active, whichever lands first', async () => {
    const doc = await seededAgreement('active');
    const stage = seededStage(doc.id, 'in_progress');
    const results = await Promise.allSettled([
      stages.setStatus(stage.id, 'in_progress', 'delivered'),
      agreements.transition(doc.id, 'active', 'disputed'),
    ]);
    const { doc: stored, log } = await snapshot(doc.id);
    expect(stored.status).toBe('disputed');
    const disputedAt = log.findIndex((e) => e.kind === 'disputed');
    expect(disputedAt).toBeGreaterThanOrEqual(0);
    expect(log.slice(disputedAt + 1).some((e) => e.kind === 'stage_delivered')).toBe(false);
    expect(results.some((r) => r.status === 'fulfilled')).toBe(true);
    await expectValidChain(doc.id);
  });
});
