import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { agreementFixture, createEnv } from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

const AGREEMENT = 'agreements/a1';

describe('agreement access', () => {
  it('lets a participant read their own agreement', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), AGREEMENT), agreementFixture());
    });

    const creator = env.authenticatedContext('creator-uid');
    await assertSucceeds(getDoc(doc(creator.firestore(), AGREEMENT)));
  });

  it('refuses a stranger', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), AGREEMENT), agreementFixture());
    });

    const stranger = env.authenticatedContext('someone-else');
    await assertFails(getDoc(doc(stranger.firestore(), AGREEMENT)));
  });

  it('refuses an unauthenticated read', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), AGREEMENT), agreementFixture());
    });

    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), AGREEMENT)));
  });
});

describe('status transitions', () => {
  it('allows draft to consented', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), AGREEMENT), agreementFixture({ status: 'draft' }));
    });

    const creator = env.authenticatedContext('creator-uid');
    await assertSucceeds(
      updateDoc(doc(creator.firestore(), AGREEMENT), { status: 'consented' }),
    );
  });

  it('refuses skipping straight from draft to active', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), AGREEMENT), agreementFixture({ status: 'draft' }));
    });

    const creator = env.authenticatedContext('creator-uid');
    await assertFails(updateDoc(doc(creator.firestore(), AGREEMENT), { status: 'active' }));
  });

  it('refuses any move out of a terminal state', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), AGREEMENT), agreementFixture({ status: 'cancelled' }));
    });

    const creator = env.authenticatedContext('creator-uid');
    await assertFails(updateDoc(doc(creator.firestore(), AGREEMENT), { status: 'active' }));
  });
});

describe('frozen terms', () => {
  it('refuses editing terms once the agreement is signed', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), AGREEMENT), agreementFixture({ status: 'signed' }));
    });

    const creator = env.authenticatedContext('creator-uid');
    await assertFails(
      updateDoc(doc(creator.firestore(), AGREEMENT), {
        terms: { ...agreementFixture().terms, what: 'Otra cosa completamente distinta' },
      }),
    );
  });

  it('refuses rewriting the content hash once signed', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), AGREEMENT), agreementFixture({ status: 'signed' }));
    });

    const creator = env.authenticatedContext('creator-uid');
    await assertFails(
      updateDoc(doc(creator.firestore(), AGREEMENT), { contentHash: 'b'.repeat(64) }),
    );
  });
});

describe('deletion', () => {
  it('never permits deleting an agreement', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), AGREEMENT), agreementFixture());
    });

    const creator = env.authenticatedContext('creator-uid');
    await assertFails(deleteDoc(doc(creator.firestore(), AGREEMENT)));
  });
});