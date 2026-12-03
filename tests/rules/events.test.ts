import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { agreementFixture, createEnv, SHA256_FIXTURE } from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'agreements/a1'), agreementFixture({ status: 'active' }));
  });
});

const EVENT = 'agreements/a1/events/e1';

const eventFixture = () => ({
  agreementId: 'a1',
  seq: 0,
  kind: 'note_added',
  summary: 'El cliente pidió cambiar el color',
  actorUid: 'creator-uid',
  declaredAt: 1_700_000_000_000,
  certifiedAt: serverTimestamp(),
  prevHash: null,
  hash: SHA256_FIXTURE,
});

describe('the event log is append-only', () => {
  it('lets a participant append an event', async () => {
    const creator = env.authenticatedContext('creator-uid');
    await assertSucceeds(setDoc(doc(creator.firestore(), EVENT), eventFixture()));
  });

  it('refuses updating an event', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), EVENT), { ...eventFixture(), certifiedAt: Date.now() });
    });

    const creator = env.authenticatedContext('creator-uid');
    await assertFails(updateDoc(doc(creator.firestore(), EVENT), { summary: 'otra cosa' }));
  });

  it('refuses deleting an event', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), EVENT), { ...eventFixture(), certifiedAt: Date.now() });
    });

    const creator = env.authenticatedContext('creator-uid');
    await assertFails(deleteDoc(doc(creator.firestore(), EVENT)));
  });

  it('refuses a client-supplied certifiedAt', async () => {
    const creator = env.authenticatedContext('creator-uid');
    await assertFails(
      setDoc(doc(creator.firestore(), EVENT), {
        ...eventFixture(),
        // Backdating is exactly what the server clock exists to prevent.
        certifiedAt: 1_600_000_000_000,
      }),
    );
  });
});