/**
 * Tests for who may make each stage change, and for simulatePayment.
 *
 * Owner: [R].
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as agreements from '@/features/agreements';
import { InvalidAgreementInputError, computeContentHash } from '@/features/agreements';
import * as stages from '@/features/stages';
import {
  AgreementNotActiveError,
  StageNotFoundError,
  StageRoleError,
  StaleStageStatusError,
  UseSimulatePaymentError,
  requiredRoleFor,
  stageEventKindFor,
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
import { stageSchema } from '@/shared/schemas';
import { STAGE_TRANSITIONS, canTransitionStage } from '@/shared/transitions';
import type {
  Agreement,
  AgreementEvent,
  AgreementStatus,
  DraftTerms,
  Role,
  Stage,
  StageStatus,
} from '@/shared/types';

const PROVIDER = { uid: 'provider-uid', displayName: 'Rosa Quispe' };
const CLIENT = { uid: 'client-uid', displayName: 'Carlos Rojas' };
const STRANGER = { uid: 'stranger-uid', displayName: 'Otra Persona' };

const ROLES: Role[] = ['provider', 'client'];
const ALL_STAGE_STATUSES = Object.keys(STAGE_TRANSITIONS) as StageStatus[];

const terms: DraftTerms = {
  what: 'Construir un muro de ladrillo',
  amount: { minorUnits: 300_000, currency: 'PEN' },
  deadline: '2026-01-31',
  includes: [],
  excludes: [],
  place: null,
};

/** Every move the stage state machine allows. */
const MOVES: [StageStatus, StageStatus][] = [];
for (const from of ALL_STAGE_STATUSES) {
  for (const to of ALL_STAGE_STATUSES) if (canTransitionStage(from, to)) MOVES.push([from, to]);
}

const otherRole = (role: Role): Role => (role === 'provider' ? 'client' : 'provider');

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

/** A stored agreement where the provider is the creator and the client takes part. */
async function seededAgreement(
  status: AgreementStatus = 'active',
  extra: Partial<Agreement> = {},
): Promise<Agreement> {
  const doc: Agreement = {
    id: `agr_seed_${Math.random().toString(36).slice(2)}`,
    status,
    terms,
    participants: {
      provider: {
        uid: PROVIDER.uid,
        role: 'provider',
        displayName: PROVIDER.displayName,
        phoneHash: null,
        proofLevel: 'confirmed',
        confirmedAt: null,
      },
      client: {
        uid: null,
        role: 'client',
        displayName: CLIENT.displayName,
        phoneHash: null,
        proofLevel: 'confirmed',
        confirmedAt: null,
      },
    },
    consentId: null,
    inviteHash: null,
    participantUids: [PROVIDER.uid, CLIENT.uid],
    contentHash: await computeContentHash(terms),
    chainHead: null,
    declaredAt: 1_700_000_000_000,
    certifiedAt: 1_700_000_000_500,
    createdBy: PROVIDER.uid,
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
    amount: { minorUnits: 100_000, currency: 'PEN' },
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
  setCurrentUser(PROVIDER);
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetStore();
});

describe('requiredRoleFor', () => {
  it('asks for the provider to deliver and the client to pay', () => {
    expect(requiredRoleFor('in_progress', 'delivered')).toBe('provider');
    expect(requiredRoleFor('disputed', 'delivered')).toBe('provider');
    expect(requiredRoleFor('delivered', 'paid')).toBe('client');
    expect(requiredRoleFor('disputed', 'paid')).toBe('client');
  });

  it('asks for no particular role on the other moves', () => {
    expect(requiredRoleFor('pending', 'in_progress')).toBeNull();
    expect(requiredRoleFor('disputed', 'in_progress')).toBeNull();
    for (const from of ['pending', 'in_progress', 'delivered', 'paid'] as const) {
      expect(requiredRoleFor(from, 'disputed'), from).toBeNull();
    }
  });

  it('answers null for a move the state machine does not allow', () => {
    expect(requiredRoleFor('pending', 'paid')).toBeNull();
    expect(requiredRoleFor('paid', 'delivered')).toBeNull();
  });

  it('uses the role names of types.ts', () => {
    const named = MOVES.map(([from, to]) => requiredRoleFor(from, to)).filter((r) => r !== null);
    expect(new Set(named)).toEqual(new Set<Role>(['provider', 'client']));
  });
});

describe('setStatus with the right role', () => {
  // Moves to `paid` are not made with setStatus: see "setStatus never pays" below.
  const SET_STATUS_MOVES = MOVES.filter(([, to]) => to !== 'paid');

  it('lets every move through with a role it accepts, and each leaves its event', async () => {
    for (const [from, to] of SET_STATUS_MOVES) {
      const accepted = requiredRoleFor(from, to) === null ? ROLES : [requiredRoleFor(from, to)!];
      for (const role of accepted) {
        const doc = await seededAgreement();
        const stage = seededStage(doc.id, from);
        const moved = await stages.setStatus(stage.id, from, to, role);

        const { log, stages: list } = await snapshot(doc.id);
        const label = `${from} -> ${to} as ${role}`;
        expect(moved.status, label).toBe(to);
        expect(list[0]?.status, label).toBe(to);
        expect(log.map((e) => e.kind), label).toEqual([stageEventKindFor(from, to)]);
        await expectValidChain(doc.id);
      }
    }
  });

  it('records the delivery by the provider and the payment by the client', async () => {
    const doc = await seededAgreement();
    const stage = seededStage(doc.id, 'in_progress');
    await stages.setStatus(stage.id, 'in_progress', 'delivered', 'provider');
    setCurrentUser(CLIENT);
    await stages.simulatePayment(stage.id, 'client');

    const log = await readLog(doc.id);
    expect(log.map((e) => [e.kind, e.actorUid])).toEqual([
      ['stage_delivered', PROVIDER.uid],
      ['stage_paid', CLIENT.uid],
    ]);
    await expectValidChain(doc.id);
  });
});

describe('setStatus never pays', () => {
  const paidMoves = MOVES.filter(([, to]) => to === 'paid');

  it('covers the two moves that reach paid', () => {
    expect(paidMoves.map(([from, to]) => `${from} -> ${to}`).sort()).toEqual([
      'delivered -> paid',
      'disputed -> paid',
    ]);
  });

  it('refuses both with UseSimulatePaymentError, whatever the role', async () => {
    for (const [from, to] of paidMoves) {
      for (const role of ROLES) {
        const doc = await seededAgreement();
        const stage = seededStage(doc.id, from);
        const attempt = stages.setStatus(stage.id, from, to, role);
        await expect(attempt, `${from} -> ${to} as ${role}`).rejects.toBeInstanceOf(UseSimulatePaymentError);
        await expect(attempt).rejects.toMatchObject({ name: 'UseSimulatePaymentError', from });
        await expect(attempt).rejects.toThrow(/Use simulatePayment/);
      }
    }
  });

  it('records nothing, changes nothing and sets no reference', async () => {
    for (const [from, to] of paidMoves) {
      const doc = await seededAgreement();
      const stage = seededStage(doc.id, from);
      const before = await snapshot(doc.id);
      await expect(stages.setStatus(stage.id, from, to, 'client')).rejects.toBeInstanceOf(
        UseSimulatePaymentError,
      );
      const after = await snapshot(doc.id);
      expect(after, `${from} -> ${to}`).toEqual(before);
      expect(after.stages[0]?.simulatedPaymentRef).toBeNull();
    }
  });

  it('answers before the role, the store and the session are looked at', async () => {
    await expect(stages.setStatus('nope', 'delivered', 'paid', 'provider')).rejects.toBeInstanceOf(
      UseSimulatePaymentError,
    );
    setCurrentUser(null);
    await expect(stages.setStatus('nope', 'disputed', 'paid', 'client')).rejects.toBeInstanceOf(
      UseSimulatePaymentError,
    );
  });

  it('still reports a move the state machine does not allow as that, not as a payment', async () => {
    for (const from of ['pending', 'in_progress', 'paid'] as const) {
      await expect(stages.setStatus('nope', from, 'paid', 'client'), from).rejects.toThrow(
        /Invalid stage transition/,
      );
    }
  });
});

describe('setStatus with the wrong role', () => {
  // Paying also needs the client, but that is checked in simulatePayment below.
  const restricted = MOVES.filter(([from, to]) => requiredRoleFor(from, to) !== null && to !== 'paid');

  it('covers the two moves that setStatus restricts to a role', () => {
    expect(restricted.map(([from, to]) => `${from} -> ${to}`).sort()).toEqual([
      'disputed -> delivered',
      'in_progress -> delivered',
    ]);
  });

  it('rejects each of them with a typed error that names both roles and the move', async () => {
    for (const [from, to] of restricted) {
      const required = requiredRoleFor(from, to)!;
      const wrong = otherRole(required);
      const doc = await seededAgreement();
      const stage = seededStage(doc.id, from);

      const attempt = stages.setStatus(stage.id, from, to, wrong);
      await expect(attempt, `${from} -> ${to}`).rejects.toBeInstanceOf(StageRoleError);
      await expect(attempt).rejects.toMatchObject({ received: wrong, required, from, to });
    }
  });

  it('is not a generic Error: it has its own name and fields', async () => {
    const doc = await seededAgreement();
    const stage = seededStage(doc.id, 'in_progress');
    const error = await stages.setStatus(stage.id, 'in_progress', 'delivered', 'client').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(StageRoleError);
    expect((error as Error).name).toBe('StageRoleError');
    expect((error as Error).message).toMatch(/in_progress -> delivered.*provider.*client/);
  });

  it('records nothing and changes nothing', async () => {
    for (const [from, to] of restricted) {
      const doc = await seededAgreement();
      const stage = seededStage(doc.id, from);
      const before = await snapshot(doc.id);
      await expect(stages.setStatus(stage.id, from, to, otherRole(requiredRoleFor(from, to)!))).rejects.toBeInstanceOf(
        StageRoleError,
      );
      expect(await snapshot(doc.id), `${from} -> ${to}`).toEqual(before);
    }
  });

  it('keeps the client from delivering, and the provider from paying through simulatePayment', async () => {
    const doc = await seededAgreement();
    const delivering = seededStage(doc.id, 'in_progress', 0);
    const paying = seededStage(doc.id, 'delivered', 1);
    await expect(stages.setStatus(delivering.id, 'in_progress', 'delivered', 'client')).rejects.toBeInstanceOf(
      StageRoleError,
    );
    await expect(stages.simulatePayment(paying.id, 'provider')).rejects.toBeInstanceOf(StageRoleError);
    expect((await snapshot(doc.id)).log).toEqual([]);
  });

  it('checks the role before reading the store or the session', async () => {
    await expect(stages.setStatus('nope', 'disputed', 'delivered', 'client')).rejects.toBeInstanceOf(StageRoleError);
    setCurrentUser(null);
    await expect(stages.setStatus('nope', 'in_progress', 'delivered', 'client')).rejects.toBeInstanceOf(
      StageRoleError,
    );
  });

  it('rejects a role that is not one of the two', async () => {
    const doc = await seededAgreement();
    const stage = seededStage(doc.id, 'in_progress');
    for (const role of ['worker', 'maestro', '', undefined, null, 'PROVIDER']) {
      const attempt = stages.setStatus(stage.id, 'in_progress', 'delivered', role as unknown as Role);
      await expect(attempt, String(role)).rejects.toBeInstanceOf(InvalidAgreementInputError);
      await expect(attempt).rejects.toMatchObject({ paths: ['role'] });
    }
  });

  it('puts the state machine ahead of the role', async () => {
    await expect(stages.setStatus('nope', 'pending', 'paid', 'provider')).rejects.toThrow(/Invalid stage transition/);
  });
});

describe('simulatePayment', () => {
  async function deliveredStage(order = 0) {
    const doc = await seededAgreement();
    const stage = seededStage(doc.id, 'delivered', order);
    return { doc, stage };
  }

  it('returns a reference that starts with SIM-', async () => {
    const { stage } = await deliveredStage();
    setCurrentUser(CLIENT);
    const ref = await stages.simulatePayment(stage.id, 'client');
    expect(ref.startsWith('SIM-')).toBe(true);
    expect(ref).toMatch(/^SIM-[0-9A-F]{12}$/);
  });

  it('stores the reference on the stage and marks it paid', async () => {
    const { doc, stage } = await deliveredStage();
    setCurrentUser(CLIENT);
    const ref = await stages.simulatePayment(stage.id, 'client');

    const [stored] = await readStages(doc.id);
    expect(stored?.status).toBe('paid');
    expect(stored?.simulatedPaymentRef).toBe(ref);
    expect(stageSchema.safeParse(stored).success).toBe(true);
    // The rule in firestore.rules accepts only references that announce a simulation.
    expect(stored?.simulatedPaymentRef).toMatch(/^SIM-.*/);
  });

  it('leaves a stage_paid event, in the same step, and the chain verifies against chainHead', async () => {
    const { doc, stage } = await deliveredStage();
    setCurrentUser(CLIENT);
    await stages.simulatePayment(stage.id, 'client');

    const { doc: stored, log } = await snapshot(doc.id);
    expect(log.map((e) => e.kind)).toEqual(['stage_paid']);
    expect(log[0]).toMatchObject({
      seq: 1,
      actorUid: CLIENT.uid,
      summary: 'Se registró el pago simulado de la etapa 1.',
    });
    expect(stored.chainHead).toBe(log[0]?.hash);
    expect(stored.updatedAt).toBe(log[0]?.certifiedAt);
    await expectValidChain(doc.id);
  });

  it('builds the reference from the hash of its own event', async () => {
    const { doc, stage } = await deliveredStage();
    setCurrentUser(CLIENT);
    const ref = await stages.simulatePayment(stage.id, 'client');
    const event = (await readLog(doc.id))[0]!;
    expect(ref).toBe(`SIM-${event.hash.slice(0, 12).toUpperCase()}`);
  });

  it('gives each payment its own reference', async () => {
    const doc = await seededAgreement();
    const a = seededStage(doc.id, 'delivered', 0);
    const b = seededStage(doc.id, 'delivered', 1);
    setCurrentUser(CLIENT);
    const first = await stages.simulatePayment(a.id, 'client');
    const second = await stages.simulatePayment(b.id, 'client');
    expect(first).not.toBe(second);
    await expectValidChain(doc.id);
  });

  it('says in the event that the payment is simulated, without banned words', async () => {
    const { doc, stage } = await deliveredStage(2);
    setCurrentUser(CLIENT);
    await stages.simulatePayment(stage.id, 'client');
    const summary = (await readLog(doc.id))[0]!.summary;
    expect(summary).toBe('Se registró el pago simulado de la etapa 3.');
    expect(summary).not.toMatch(/contrato|firma|validez|hash|blockchain/i);
  });

  it('uses no network', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { stage } = await deliveredStage();
    setCurrentUser(CLIENT);
    await stages.simulatePayment(stage.id, 'client');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  describe('rejections', () => {
    it('refuses the provider with the same typed error, and records nothing', async () => {
      const { doc, stage } = await deliveredStage();
      const before = await snapshot(doc.id);
      const attempt = stages.simulatePayment(stage.id, 'provider');
      await expect(attempt).rejects.toBeInstanceOf(StageRoleError);
      await expect(attempt).rejects.toMatchObject({
        received: 'provider',
        required: 'client',
        from: 'delivered',
        to: 'paid',
      });
      expect(await snapshot(doc.id)).toEqual(before);
    });

    it('refuses a role that is not one of the two', async () => {
      const { stage } = await deliveredStage();
      await expect(
        stages.simulatePayment(stage.id, 'worker' as unknown as Role),
      ).rejects.toBeInstanceOf(InvalidAgreementInputError);
    });

    it('refuses a stage that is not delivered, and leaves it without a reference', async () => {
      for (const status of ['pending', 'in_progress', 'paid', 'disputed'] as const) {
        const doc = await seededAgreement();
        const stage = seededStage(doc.id, status);
        setCurrentUser(CLIENT);
        const before = await snapshot(doc.id);
        const attempt = stages.simulatePayment(stage.id, 'client');
        await expect(attempt, status).rejects.toBeInstanceOf(StaleStageStatusError);
        await expect(attempt).rejects.toMatchObject({ expected: 'delivered', actual: status });
        expect(await snapshot(doc.id), status).toEqual(before);
      }
    });

    it('cannot pay the same stage twice', async () => {
      const { doc, stage } = await deliveredStage();
      setCurrentUser(CLIENT);
      await stages.simulatePayment(stage.id, 'client');
      await expect(stages.simulatePayment(stage.id, 'client')).rejects.toBeInstanceOf(
        StaleStageStatusError,
      );
      expect((await readLog(doc.id)).map((e) => e.kind)).toEqual(['stage_paid']);
    });

    it('refuses while the agreement is not active', async () => {
      for (const status of ['draft', 'signed', 'invited', 'completed', 'disputed', 'cancelled'] as const) {
        const doc = await seededAgreement(status);
        const stage = seededStage(doc.id, 'delivered');
        setCurrentUser(CLIENT);
        const before = await snapshot(doc.id);
        await expect(stages.simulatePayment(stage.id, 'client'), status).rejects.toBeInstanceOf(
          AgreementNotActiveError,
        );
        expect(await snapshot(doc.id), status).toEqual(before);
      }
    });

    it('treats an unknown stage and a stranger as not found', async () => {
      const { stage } = await deliveredStage();
      setCurrentUser(CLIENT);
      await expect(stages.simulatePayment('nope', 'client')).rejects.toBeInstanceOf(StageNotFoundError);
      setCurrentUser(STRANGER);
      await expect(stages.simulatePayment(stage.id, 'client')).rejects.toBeInstanceOf(StageNotFoundError);
    });

    it('needs a signed-in user', async () => {
      const { stage } = await deliveredStage();
      setCurrentUser(null);
      await expect(stages.simulatePayment(stage.id, 'client')).rejects.toBeInstanceOf(NotSignedInError);
    });

    it('lets only one of two simultaneous payments through, and records it once', async () => {
      const { doc, stage } = await deliveredStage();
      setCurrentUser(CLIENT);
      const results = await Promise.allSettled([
        stages.simulatePayment(stage.id, 'client'),
        stages.simulatePayment(stage.id, 'client'),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect((await readLog(doc.id)).map((e) => e.kind)).toEqual(['stage_paid']);
      await expectValidChain(doc.id);
    });
  });
});
