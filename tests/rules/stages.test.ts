import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import {
  AGREEMENT,
  AGREEMENT_ID,
  CREATOR,
  STRANGER,
  VISITOR,
  agreementFixture,
  createEnv,
  fsOf,
  seed,
  seedJoined,
} from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env.cleanup();
});

const stage = (status: string, order = 0, extra: Record<string, unknown> = {}) => ({
  agreementId: AGREEMENT_ID,
  order,
  title: `Etapa ${order + 1}`,
  amount: { minorUnits: 30_000, currency: 'PEN' },
  status,
  dueDate: null,
  simulatedPaymentRef: status === 'paid' ? 'SIM-1700000000000' : null,
  ...extra,
});

const path = (id: string) => `${AGREEMENT}/stages/${id}`;
const WORKER = CREATOR; // role: provider
const CLIENT = VISITOR; // role: client

describe('creating the stage plan', () => {
  beforeEach(async () => {
    await env.clearFirestore();
    await seed(env, [[AGREEMENT, agreementFixture({ status: 'recorded' })]]);
  });

  it('lets the creator write a pending stage before signing', async () => {
    await assertSucceeds(setDoc(doc(fsOf(env, CREATOR), path('s1')), stage('pending')));
  });

  it('refuses a stranger', async () => {
    await assertFails(setDoc(doc(fsOf(env, STRANGER), path('s1')), stage('pending')));
  });

  it.each([
    ['paid', stage('paid')],
    ['delivered', stage('delivered')],
    ['a payment reference on a pending stage', stage('pending', 0, { simulatedPaymentRef: 'SIM-1' })],
    ['a zero amount', stage('pending', 0, { amount: { minorUnits: 0, currency: 'PEN' } })],
    ['a fractional amount', stage('pending', 0, { amount: { minorUnits: 10.5, currency: 'PEN' } })],
    ['an empty title', stage('pending', 0, { title: '' })],
    ['another agreement id', stage('pending', 0, { agreementId: 'otro' })],
    ['an extra field', stage('pending', 0, { note: 'x' })],
  ])('refuses a stage with %s', async (_label, data) => {
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path('s1')), data));
  });

  it('refuses writing a stage once the agreement is signed', async () => {
    await env.clearFirestore();
    await seed(env, [[AGREEMENT, agreementFixture({ status: 'signed' })]]);
    await assertFails(setDoc(doc(fsOf(env, CREATOR), path('s1')), stage('pending')));
  });

  it('refuses the counterpart writing a stage', async () => {
    await env.clearFirestore();
    await seedJoined(env, { status: 'active' });
    await assertFails(setDoc(doc(fsOf(env, CLIENT), path('s1')), stage('pending')));
  });
});

describe('moving a stage', () => {
  beforeEach(async () => {
    await env.clearFirestore();
    await seedJoined(env, { status: 'active' });
    await seed(env, [
      [path('pending'), stage('pending', 0)],
      [path('working'), stage('in_progress', 1)],
      [path('delivered'), stage('delivered', 2)],
      [path('paid'), stage('paid', 3)],
      [path('disputed'), stage('disputed', 4)],
    ]);
  });

  const move = (uid: string, id: string, patch: Record<string, unknown>) =>
    updateDoc(doc(fsOf(env, uid), path(id)), patch);

  describe('only the worker delivers', () => {
    it('lets the worker start a stage', async () => {
      await assertSucceeds(move(WORKER, 'pending', { status: 'in_progress' }));
    });

    it('lets the worker deliver a stage', async () => {
      await assertSucceeds(move(WORKER, 'working', { status: 'delivered' }));
    });

    it('refuses the client starting a stage', async () => {
      await assertFails(move(CLIENT, 'pending', { status: 'in_progress' }));
    });

    it('refuses the client marking a stage as delivered', async () => {
      await assertFails(move(CLIENT, 'working', { status: 'delivered' }));
    });
  });

  describe('only the client approves and pays', () => {
    it('lets the client approve a delivered stage with a simulated payment', async () => {
      await assertSucceeds(
        move(CLIENT, 'delivered', { status: 'paid', simulatedPaymentRef: 'SIM-2-1700000000000' }),
      );
    });

    it('refuses the worker approving their own delivery', async () => {
      await assertFails(
        move(WORKER, 'delivered', { status: 'paid', simulatedPaymentRef: 'SIM-2-1700000000000' }),
      );
    });

    it('refuses approving without a payment reference', async () => {
      await assertFails(move(CLIENT, 'delivered', { status: 'paid' }));
    });

    it.each(['PAY-123', 'sim-123', 'SIM', '', 'https://pago.example/1'])(
      'refuses the payment reference %j because it is not a simulation',
      async (ref) => {
        await assertFails(move(CLIENT, 'delivered', { status: 'paid', simulatedPaymentRef: ref }));
      },
    );

    it('refuses a payment reference that is not text', async () => {
      await assertFails(move(CLIENT, 'delivered', { status: 'paid', simulatedPaymentRef: 12345 }));
    });
  });

  describe('disputes and skipped steps', () => {
    it.each([
      ['the worker', WORKER, 'pending'],
      ['the client', CLIENT, 'working'],
      ['the worker', WORKER, 'delivered'],
      ['the client', CLIENT, 'paid'],
    ])('lets %s raise a dispute', async (_who, uid, id) => {
      await assertSucceeds(move(uid, id, { status: 'disputed' }));
    });

    it('lets the worker resume a disputed stage', async () => {
      await assertSucceeds(move(WORKER, 'disputed', { status: 'in_progress' }));
    });

    it('refuses the client resuming work on a disputed stage', async () => {
      await assertFails(move(CLIENT, 'disputed', { status: 'in_progress' }));
    });

    it.each([
      ['pending', 'paid'],
      ['pending', 'delivered'],
      ['working', 'paid'],
      ['working', 'pending'],
      ['delivered', 'pending'],
      ['paid', 'delivered'],
    ])('refuses jumping a %s stage to %s', async (id, to) => {
      const uid = to === 'paid' ? CLIENT : WORKER;
      const patch =
        to === 'paid' ? { status: to, simulatedPaymentRef: 'SIM-9-1' } : { status: to };
      await assertFails(move(uid, id, patch));
    });
  });

  describe('what cannot change', () => {
    it.each([
      ['the amount', { amount: { minorUnits: 1, currency: 'PEN' } }],
      ['the title', { title: 'Otra etapa' }],
      ['the order', { order: 9 }],
      ['the due date', { dueDate: '2030-01-01' }],
      ['the agreement id', { agreementId: 'otro' }],
    ])('refuses changing %s while moving', async (_label, extra) => {
      await assertFails(move(WORKER, 'pending', { status: 'in_progress', ...extra }));
    });

    it('refuses setting a payment reference on a move that is not a payment', async () => {
      await assertFails(
        move(WORKER, 'pending', { status: 'in_progress', simulatedPaymentRef: 'SIM-1' }),
      );
    });

    it('refuses a write that changes nothing', async () => {
      await assertFails(move(WORKER, 'pending', { title: 'Etapa 1' }));
    });
  });

  describe('who and when', () => {
    it('refuses a stranger', async () => {
      await assertFails(move(STRANGER, 'pending', { status: 'in_progress' }));
    });

    it('refuses moving a stage before the agreement is active', async () => {
      await env.clearFirestore();
      await seed(env, [
        [AGREEMENT, agreementFixture({ status: 'invited' })],
        [path('pending'), stage('pending', 0)],
      ]);
      await assertFails(move(WORKER, 'pending', { status: 'in_progress' }));
    });

    it('refuses deleting a stage', async () => {
      await assertFails(deleteDoc(doc(fsOf(env, WORKER), path('pending'))));
      await assertFails(deleteDoc(doc(fsOf(env, CLIENT), path('pending'))));
    });
  });
});

describe('reading stages', () => {
  beforeEach(async () => {
    await env.clearFirestore();
    await seedJoined(env, { status: 'active' });
    await seed(env, [[path('s1'), stage('pending')]]);
  });

  it('lets both participants read', async () => {
    await assertSucceeds(getDoc(doc(fsOf(env, CREATOR), path('s1'))));
    await assertSucceeds(getDoc(doc(fsOf(env, VISITOR), path('s1'))));
  });

  it('refuses a stranger and an unauthenticated read', async () => {
    await assertFails(getDoc(doc(fsOf(env, STRANGER), path('s1'))));
    await assertFails(getDoc(doc(fsOf(env, null), path('s1'))));
  });
});
