import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AGREEMENT,
  CONSENT_ID,
  CREATOR,
  STRANGER,
  TERMS,
  VISITOR,
  agreementFixture,
  chainEntries,
  consentEntry,
  createEnv,
  eventDoc,
  eventHash,
  eventPath,
  fsOf,
  hex64,
  joinedParticipants,
  newAgreementInput,
  participant,
  seed,
  seedInvited,
  seedJoined,
} from './setup';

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

const creatorDb = () => fsOf(env, CREATOR);

describe('reading', () => {
  beforeEach(async () => {
    await seed(env, [[AGREEMENT, agreementFixture()]]);
  });

  it('lets a participant read their own agreement', async () => {
    await assertSucceeds(getDoc(doc(creatorDb(), AGREEMENT)));
  });

  it('refuses a stranger', async () => {
    await assertFails(getDoc(doc(fsOf(env, STRANGER), AGREEMENT)));
  });

  it('refuses an unauthenticated read', async () => {
    await assertFails(getDoc(doc(fsOf(env, null), AGREEMENT)));
  });

  it('lets a user list only their own agreements', async () => {
    const mine = query(collection(creatorDb(), 'agreements'), where('participantUids', 'array-contains', CREATOR));
    await assertSucceeds(getDocs(mine));
  });

  it('refuses listing agreements that are not yours', async () => {
    const theirs = query(
      collection(fsOf(env, STRANGER), 'agreements'),
      where('participantUids', 'array-contains', CREATOR),
    );
    await assertFails(getDocs(theirs));
  });

  it('refuses listing every agreement', async () => {
    await assertFails(getDocs(collection(creatorDb(), 'agreements')));
  });
});

describe('creating', () => {
  const create = (uid: string | null, data: Record<string, unknown>) =>
    setDoc(doc(fsOf(env, uid), AGREEMENT), data);

  it('lets a signed-in user create a draft', async () => {
    await assertSucceeds(create(CREATOR, newAgreementInput()));
  });

  it('refuses an unauthenticated create', async () => {
    await assertFails(create(null, newAgreementInput()));
  });

  it('refuses creating on behalf of someone else', async () => {
    await assertFails(create(STRANGER, newAgreementInput()));
  });

  it.each(['signed', 'invited', 'active', 'completed'])(
    'refuses a first status of %s',
    async (status) => {
      await assertFails(create(CREATOR, newAgreementInput({ status })));
    },
  );

  it('refuses a client-supplied certifiedAt', async () => {
    await assertFails(create(CREATOR, newAgreementInput({ certifiedAt: new Date(1_600_000_000_000) })));
  });

  it('refuses an extra field such as a fingerprint', async () => {
    await assertFails(create(CREATOR, newAgreementInput({ fingerprint: 'abc' })));
  });

  it.each(['biometricTemplate', 'faceEmbedding', 'dni', 'phone', 'location'])(
    'refuses the forbidden field %s',
    async (field) => {
      await assertFails(create(CREATOR, newAgreementInput({ [field]: 'x' })));
    },
  );

  it('refuses a missing field', async () => {
    const { contentHash: _omit, ...rest } = newAgreementInput();
    await assertFails(create(CREATOR, rest));
  });

  it('refuses adding another uid as a participant', async () => {
    await assertFails(create(CREATOR, newAgreementInput({ participantUids: [CREATOR, STRANGER] })));
  });

  it('refuses a counterpart uid assigned at creation', async () => {
    await assertFails(
      create(
        CREATOR,
        newAgreementInput({
          participantUids: [CREATOR, VISITOR],
          participants: joinedParticipants(),
        }),
      ),
    );
  });

  it('refuses two participants with the same role', async () => {
    await assertFails(
      create(
        CREATOR,
        newAgreementInput({
          participants: {
            provider: participant('provider', CREATOR, 'Maestro Demo'),
            client: participant('provider', null, 'Cliente Demo'),
          },
        }),
      ),
    );
  });

  it('refuses a creator who starts as already signed', async () => {
    await assertFails(
      create(
        CREATOR,
        newAgreementInput({
          participants: {
            provider: { ...participant('provider', CREATOR, 'Maestro Demo'), proofLevel: 'signed' },
            client: participant('client', null, 'Cliente Demo'),
          },
        }),
      ),
    );
  });

  it('refuses a plain phone number in the participant', async () => {
    await assertFails(
      create(
        CREATOR,
        newAgreementInput({
          participants: {
            provider: participant('provider', CREATOR, 'Maestro Demo'),
            client: { ...participant('client', null, 'Cliente Demo'), phoneHash: '+51999999999' },
          },
        }),
      ),
    );
  });

  it('refuses a chain head or invite or consent at creation', async () => {
    await assertFails(create(CREATOR, newAgreementInput({ chainHead: hex64(1) })));
    await assertFails(create(CREATOR, newAgreementInput({ inviteHash: hex64(1) })));
    await assertFails(create(CREATOR, newAgreementInput({ consentId: CONSENT_ID })));
  });

  it.each([
    ['a description that is too short', { ...TERMS, what: 'ab' }],
    ['a negative amount', { ...TERMS, amount: { minorUnits: -1, currency: 'PEN' } }],
    ['a fractional amount', { ...TERMS, amount: { minorUnits: 10.5, currency: 'PEN' } }],
    ['an unknown currency', { ...TERMS, amount: { minorUnits: 100, currency: 'EUR' } }],
    ['a malformed deadline', { ...TERMS, deadline: '20/12/2026' }],
    ['an extra term field', { ...TERMS, address: 'Av. Siempre Viva 742' }],
  ])('refuses terms with %s', async (_label, terms) => {
    await assertFails(create(CREATOR, newAgreementInput({ terms })));
  });

  it('refuses a content hash that is not a SHA-256', async () => {
    await assertFails(create(CREATOR, newAgreementInput({ contentHash: 'abc' })));
  });
});

describe('status transitions by the creator', () => {
  const consentBatch = async () => {
    const db = creatorDb();
    const batch = writeBatch(db);
    batch.update(doc(db, AGREEMENT), {
      status: 'consented',
      consentId: CONSENT_ID,
      chainHead: eventHash(1),
      updatedAt: 1,
    });
    batch.set(doc(db, eventPath(1)), eventDoc(1, null, 'consent_given'));
    return batch.commit();
  };

  it('moves draft to consented with a consent record and its event', async () => {
    await seed(env, [consentEntry, [AGREEMENT, agreementFixture()]]);
    await assertSucceeds(consentBatch());
  });

  it('refuses consented when the consent record does not exist', async () => {
    await seed(env, [[AGREEMENT, agreementFixture()]]);
    await assertFails(consentBatch());
  });

  it('refuses consented without the event', async () => {
    await seed(env, [consentEntry, [AGREEMENT, agreementFixture()]]);
    await assertFails(
      updateDoc(doc(creatorDb(), AGREEMENT), {
        status: 'consented',
        consentId: CONSENT_ID,
        chainHead: eventHash(1),
        updatedAt: 1,
      }),
    );
  });

  it('refuses consented with an event of the wrong kind', async () => {
    await seed(env, [consentEntry, [AGREEMENT, agreementFixture()]]);
    const db = creatorDb();
    const batch = writeBatch(db);
    batch.update(doc(db, AGREEMENT), {
      status: 'consented',
      consentId: CONSENT_ID,
      chainHead: eventHash(1),
      updatedAt: 1,
    });
    batch.set(doc(db, eventPath(1)), eventDoc(1, null, 'note_added'));
    await assertFails(batch.commit());
  });

  it('refuses a consent record that belongs to another user', async () => {
    await seed(env, [
      [`users/${STRANGER}/consents/${CONSENT_ID}`, { noticeVersion: 'v1', acceptedAt: new Date(), heard: true, channel: 'audio', locale: 'es' }],
      [AGREEMENT, agreementFixture()],
    ]);
    await assertFails(consentBatch());
  });

  it('moves consented to recorded and recorded to in_review', async () => {
    await seed(env, [consentEntry, ...chainEntries(1), [AGREEMENT, agreementFixture({ status: 'consented', consentId: CONSENT_ID, chainHead: eventHash(1) })]]);
    await assertSucceeds(updateDoc(doc(creatorDb(), AGREEMENT), { status: 'recorded', updatedAt: 2 }));
    await assertSucceeds(updateDoc(doc(creatorDb(), AGREEMENT), { status: 'in_review', updatedAt: 3 }));
  });

  describe('signing', () => {
    beforeEach(async () => {
      await seed(env, [
        consentEntry,
        ...chainEntries(1),
        [AGREEMENT, agreementFixture({ status: 'in_review', consentId: CONSENT_ID, chainHead: eventHash(1) })],
      ]);
    });

    const signBatch = (extra: Record<string, unknown> = {}, kind = 'signed') => {
      const db = creatorDb();
      const batch = writeBatch(db);
      batch.update(doc(db, AGREEMENT), {
        status: 'signed',
        'participants.provider.confirmedAt': serverTimestamp(),
        'participants.provider.proofLevel': 'signed',
        chainHead: eventHash(2),
        updatedAt: 4,
        ...extra,
      });
      batch.set(doc(db, eventPath(2)), eventDoc(2, eventHash(1), kind));
      return batch.commit();
    };

    it('lets the creator sign with their own entry and a signed event', async () => {
      await assertSucceeds(signBatch());
    });

    it('refuses signing without the event', async () => {
      await assertFails(
        updateDoc(doc(creatorDb(), AGREEMENT), {
          status: 'signed',
          'participants.provider.confirmedAt': serverTimestamp(),
          'participants.provider.proofLevel': 'signed',
          chainHead: eventHash(2),
          updatedAt: 4,
        }),
      );
    });

    it('refuses signing with an event of the wrong kind', async () => {
      await assertFails(signBatch({}, 'note_added'));
    });

    it('refuses a client-supplied confirmation time', async () => {
      await assertFails(signBatch({ 'participants.provider.confirmedAt': new Date(1_600_000_000_000) }));
    });

    it('refuses signing that also claims the counterpart confirmed', async () => {
      await assertFails(signBatch({ 'participants.client.confirmedAt': serverTimestamp() }));
    });

    it('refuses a proof level the device cannot back', async () => {
      await assertFails(signBatch({ 'participants.provider.proofLevel': 'verified' }));
    });

    it('refuses signing terms that have no amount or deadline', async () => {
      await assertFails(signBatch({ terms: { ...TERMS, amount: null } }));
      await assertFails(signBatch({ terms: { ...TERMS, deadline: null } }));
    });
  });

  it('refuses skipping straight from draft to active', async () => {
    await seed(env, [[AGREEMENT, agreementFixture()]]);
    await assertFails(updateDoc(doc(creatorDb(), AGREEMENT), { status: 'active' }));
  });

  it('refuses skipping the signature', async () => {
    await seed(env, [[AGREEMENT, agreementFixture({ status: 'in_review', consentId: CONSENT_ID })]]);
    await assertFails(updateDoc(doc(creatorDb(), AGREEMENT), { status: 'invited' }));
  });

  it('lets the creator cancel before the counterpart confirms', async () => {
    await seed(env, [[AGREEMENT, agreementFixture({ status: 'recorded' })]]);
    await assertSucceeds(updateDoc(doc(creatorDb(), AGREEMENT), { status: 'cancelled', updatedAt: 5 }));
  });
});

describe('who may move the status', () => {
  it('refuses the counterpart cancelling', async () => {
    await seedJoined(env);
    await assertFails(updateDoc(doc(fsOf(env, VISITOR), AGREEMENT), { status: 'cancelled', updatedAt: 5 }));
  });

  it('refuses the creator confirming for the counterpart', async () => {
    await seedInvited(env);
    await assertFails(updateDoc(doc(creatorDb(), AGREEMENT), { status: 'active', updatedAt: 5 }));
  });

  it('refuses the creator declining for the counterpart', async () => {
    await seedInvited(env);
    await assertFails(updateDoc(doc(creatorDb(), AGREEMENT), { status: 'declined', updatedAt: 5 }));
  });

  it('lets either party raise a dispute once the agreement is live', async () => {
    await seedJoined(env, { status: 'active' });
    await assertSucceeds(updateDoc(doc(fsOf(env, VISITOR), AGREEMENT), { status: 'disputed', updatedAt: 5 }));
  });

  it('refuses the counterpart cancelling a disputed agreement', async () => {
    await seedJoined(env, { status: 'disputed' });
    await assertFails(updateDoc(doc(fsOf(env, VISITOR), AGREEMENT), { status: 'cancelled', updatedAt: 5 }));
  });

  it('refuses a stranger moving anything', async () => {
    await seed(env, [[AGREEMENT, agreementFixture({ status: 'recorded' })]]);
    await assertFails(updateDoc(doc(fsOf(env, STRANGER), AGREEMENT), { status: 'cancelled', updatedAt: 5 }));
  });
});

describe('frozen terms', () => {
  it.each(['signed', 'invited', 'active', 'completed', 'disputed', 'expired'])(
    'refuses editing the terms when the status is %s',
    async (status) => {
      await seed(env, [[AGREEMENT, agreementFixture({ status })]]);
      await assertFails(
        updateDoc(doc(creatorDb(), AGREEMENT), {
          terms: { ...TERMS, what: 'Otra cosa completamente distinta' },
        }),
      );
    },
  );

  it('refuses rewriting the content hash once signed', async () => {
    await seed(env, [[AGREEMENT, agreementFixture({ status: 'signed' })]]);
    await assertFails(updateDoc(doc(creatorDb(), AGREEMENT), { contentHash: 'b'.repeat(64) }));
  });

  it('refuses the counterpart editing the terms of a live agreement', async () => {
    await seedJoined(env, { status: 'active' });
    await assertFails(
      updateDoc(doc(fsOf(env, VISITOR), AGREEMENT), {
        terms: { ...TERMS, amount: { minorUnits: 1, currency: 'PEN' } },
      }),
    );
  });

  it('refuses changing the amount of a live agreement', async () => {
    await seedJoined(env, { status: 'active' });
    await assertFails(
      updateDoc(doc(creatorDb(), AGREEMENT), {
        terms: { ...TERMS, amount: { minorUnits: 1, currency: 'PEN' } },
      }),
    );
  });

  it('lets the creator correct the terms while it is still in review', async () => {
    await seed(env, [[AGREEMENT, agreementFixture({ status: 'in_review' })]]);
    await assertSucceeds(
      updateDoc(doc(creatorDb(), AGREEMENT), {
        terms: { ...TERMS, what: 'Pintar tres cuartos del segundo piso' },
        contentHash: 'c'.repeat(64),
        updatedAt: 9,
      }),
    );
  });
});

describe('fields that never change', () => {
  beforeEach(async () => {
    await seed(env, [[AGREEMENT, agreementFixture({ status: 'recorded' })]]);
  });

  it.each([
    ['createdBy', { createdBy: STRANGER }],
    ['declaredAt', { declaredAt: 5 }],
    ['certifiedAt', { certifiedAt: serverTimestamp() }],
    ['participantUids', { participantUids: [CREATOR, STRANGER] }],
    ['the creator uid', { 'participants.provider.uid': STRANGER }],
    ['the counterpart uid, outside a join', { 'participants.client.uid': STRANGER }],
    ['a participant name', { 'participants.provider.displayName': 'Otro Nombre' }],
    ['a participant role', { 'participants.provider.role': 'client' }],
    ['an unknown field', { fingerprint: 'abc' }],
  ])('refuses changing %s', async (_label, patch) => {
    await assertFails(updateDoc(doc(creatorDb(), AGREEMENT), patch));
  });

  it('refuses setting the invite hash without an invite', async () => {
    await assertFails(updateDoc(doc(creatorDb(), AGREEMENT), { inviteHash: hex64(7) }));
  });

  it('refuses moving the chain head without an event', async () => {
    await assertFails(updateDoc(doc(creatorDb(), AGREEMENT), { chainHead: hex64(7) }));
  });
});

describe('final states', () => {
  it.each(['declined', 'cancelled'])('refuses any update once the status is %s', async (status) => {
    await seed(env, [[AGREEMENT, agreementFixture({ status })]]);
    await assertFails(updateDoc(doc(creatorDb(), AGREEMENT), { status: 'active' }));
    await assertFails(updateDoc(doc(creatorDb(), AGREEMENT), { updatedAt: 99 }));
  });
});

describe('deletion', () => {
  it('never permits deleting an agreement', async () => {
    await seed(env, [[AGREEMENT, agreementFixture()]]);
    await assertFails(deleteDoc(doc(creatorDb(), AGREEMENT)));
  });

  it('refuses deleting even for the counterpart', async () => {
    await seedJoined(env);
    await assertFails(deleteDoc(doc(fsOf(env, VISITOR), AGREEMENT)));
  });
});
