/**
 * The counterpart flow, open decision D2 option B (design-invites.md): a link carries a
 * token, the document id is the SHA-256 of the token, and the token turns an anonymous
 * visitor into the counterpart exactly once. Then one tap confirms, or one tap declines.
 */
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AGREEMENT,
  CONSENT_ID,
  CREATOR,
  EXPIRED,
  INVITE,
  INVITE_HASH,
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
  inviteDoc,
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

const hoursFromNow = (h: number) => Timestamp.fromMillis(Date.now() + h * 3_600_000);

const signedProvider = () => ({
  ...participant('provider', CREATOR, 'Maestro Demo'),
  proofLevel: 'signed',
  confirmedAt: Timestamp.fromMillis(1_700_000_000_000),
});

/** A signed agreement waiting to be invited: events 1 and 2 exist, the head is event 2. */
async function seedSigned(status: 'signed' | 'expired' = 'signed', head = 2) {
  await seed(env, [
    consentEntry,
    ...chainEntries(head === 3 ? 3 : 2),
    [
      AGREEMENT,
      agreementFixture({
        status,
        consentId: CONSENT_ID,
        chainHead: eventHash(head),
        inviteHash: status === 'expired' ? INVITE_HASH : null,
        participants: { provider: signedProvider(), client: participant('client', null, 'Cliente Demo') },
      }),
    ],
    ...(status === 'expired' ? ([[INVITE, inviteDoc({ expiresAt: EXPIRED })]] as const) : []),
  ]);
}

// ---------- the creator sends the invite ----------

function sendInvite(
  uid: string,
  opts: {
    hash?: string;
    invite?: Record<string, unknown>;
    patch?: Record<string, unknown>;
    event?: Record<string, unknown> | null;
    head?: number;
    skipAgreement?: boolean;
  } = {},
) {
  const hash = opts.hash ?? INVITE_HASH;
  const head = opts.head ?? 2;
  const db = fsOf(env, uid);
  const batch = writeBatch(db);
  batch.set(doc(db, `invites/${hash}`), {
    ...inviteDoc({ createdAt: serverTimestamp(), expiresAt: hoursFromNow(71) }),
    ...opts.invite,
  });
  if (!opts.skipAgreement) {
    batch.update(doc(db, AGREEMENT), {
      status: 'invited',
      inviteHash: hash,
      chainHead: eventHash(head + 1),
      updatedAt: 6,
      ...opts.patch,
    });
  }
  if (opts.event !== null) {
    batch.set(
      doc(db, eventPath(head + 1)),
      opts.event ?? eventDoc(head + 1, eventHash(head), 'invite_sent', uid),
    );
  }
  return batch.commit();
}

describe('the creator sends an invite', () => {
  beforeEach(async () => {
    await seedSigned();
  });

  it('creates the invite, moves to invited and logs the event in one batch', async () => {
    await assertSucceeds(sendInvite(CREATOR));
  });

  it('refuses an invite from someone who is not the creator', async () => {
    await assertFails(sendInvite(STRANGER, { event: eventDoc(3, eventHash(2), 'invite_sent', STRANGER) }));
  });

  it('refuses an invite document alone, without moving the agreement', async () => {
    await assertFails(sendInvite(CREATOR, { skipAgreement: true, event: null }));
  });

  it('refuses moving to invited without the invite document', async () => {
    const db = fsOf(env, CREATOR);
    const batch = writeBatch(db);
    batch.update(doc(db, AGREEMENT), {
      status: 'invited',
      inviteHash: INVITE_HASH,
      chainHead: eventHash(3),
      updatedAt: 6,
    });
    batch.set(doc(db, eventPath(3)), eventDoc(3, eventHash(2), 'invite_sent'));
    await assertFails(batch.commit());
  });

  it('refuses moving to invited without the event', async () => {
    await assertFails(sendInvite(CREATOR, { event: null, patch: { chainHead: null } }));
  });

  it('refuses an invite that lasts more than 72 hours', async () => {
    await assertFails(sendInvite(CREATOR, { invite: { expiresAt: hoursFromNow(80) } }));
  });

  it('refuses an invite that is already expired', async () => {
    await assertFails(sendInvite(CREATOR, { invite: { expiresAt: EXPIRED } }));
  });

  it('refuses an invite created already used', async () => {
    await assertFails(sendInvite(CREATOR, { invite: { usedAt: serverTimestamp(), usedBy: VISITOR } }));
  });

  it('refuses an invite addressed to the creator own role', async () => {
    await assertFails(sendInvite(CREATOR, { invite: { role: 'provider' } }));
  });

  it('refuses an invite for another agreement', async () => {
    await assertFails(sendInvite(CREATOR, { invite: { agreementId: 'otro' } }));
  });

  it('refuses a document id that is not a SHA-256', async () => {
    await assertFails(sendInvite(CREATOR, { hash: 'token-en-claro' }));
  });

  it('refuses a field that stores the plain token', async () => {
    await assertFails(sendInvite(CREATOR, { invite: { token: 'abc' } }));
  });

  it('refuses a client-supplied creation time', async () => {
    await assertFails(sendInvite(CREATOR, { invite: { createdAt: new Date(1_600_000_000_000) } }));
  });

  it('refuses an agreement hash that differs from the invite id', async () => {
    await assertFails(sendInvite(CREATOR, { patch: { inviteHash: hex64(0x999) } }));
  });

  it('refuses inviting an agreement that is not signed', async () => {
    await env.clearFirestore();
    await seed(env, [[AGREEMENT, agreementFixture({ status: 'in_review' })]]);
    await assertFails(sendInvite(CREATOR, { event: null, patch: { chainHead: null } }));
  });
});

describe('re-issuing after an invite expired', () => {
  it('lets the creator issue a new invite from expired', async () => {
    await seedSigned('expired', 3);
    const newHash = hex64(0xdef);
    const db = fsOf(env, CREATOR);
    const batch = writeBatch(db);
    batch.set(doc(db, `invites/${newHash}`), inviteDoc({ createdAt: serverTimestamp(), expiresAt: hoursFromNow(71) }));
    batch.update(doc(db, AGREEMENT), { status: 'invited', inviteHash: newHash, chainHead: eventHash(4), updatedAt: 9 });
    batch.set(doc(db, eventPath(4)), eventDoc(4, eventHash(3), 'invite_sent'));
    await assertSucceeds(batch.commit());
  });

  it('refuses re-using the old invite id', async () => {
    await seedSigned('expired', 3);
    const db = fsOf(env, CREATOR);
    const batch = writeBatch(db);
    batch.set(doc(db, INVITE), inviteDoc({ createdAt: serverTimestamp(), expiresAt: hoursFromNow(71) }));
    batch.update(doc(db, AGREEMENT), { status: 'invited', chainHead: eventHash(4), updatedAt: 9 });
    batch.set(doc(db, eventPath(4)), eventDoc(4, eventHash(3), 'invite_sent'));
    await assertFails(batch.commit());
  });
});

// ---------- the visitor opens the link ----------

describe('loading an invite', () => {
  beforeEach(async () => {
    await seedInvited(env);
  });

  it('lets a signed-in visitor load a usable invite by its exact id', async () => {
    await assertSucceeds(getDoc(doc(fsOf(env, VISITOR), INVITE)));
  });

  it('refuses a visitor with no session', async () => {
    await assertFails(getDoc(doc(fsOf(env, null), INVITE)));
  });

  it('refuses listing invites, so tokens cannot be enumerated', async () => {
    await assertFails(getDocs(collection(fsOf(env, VISITOR), 'invites')));
  });

  it('refuses an expired invite', async () => {
    await env.clearFirestore();
    await seedInvited(env, {}, { expiresAt: EXPIRED });
    await assertFails(getDoc(doc(fsOf(env, VISITOR), INVITE)));
  });

  it('refuses another visitor once the invite was used, but lets the one who used it back in', async () => {
    await env.clearFirestore();
    await seedJoined(env);
    await assertFails(getDoc(doc(fsOf(env, STRANGER), INVITE)));
    await assertSucceeds(getDoc(doc(fsOf(env, VISITOR), INVITE)));
  });

  it('refuses editing or deleting the invite', async () => {
    await assertFails(updateDoc(doc(fsOf(env, VISITOR), INVITE), { expiresAt: hoursFromNow(500) }));
    await assertFails(updateDoc(doc(fsOf(env, CREATOR), INVITE), { expiresAt: hoursFromNow(500) }));
    await assertFails(deleteDoc(doc(fsOf(env, CREATOR), INVITE)));
  });
});

// ---------- the join ----------

function join(
  uid: string,
  opts: {
    patch?: Record<string, unknown>;
    skipInvite?: boolean;
    skipAgreement?: boolean;
    inviteId?: string;
    agreementId?: string;
    invitePatch?: Record<string, unknown>;
  } = {},
) {
  const db = fsOf(env, uid);
  const batch = writeBatch(db);
  if (!opts.skipInvite) {
    batch.update(doc(db, opts.inviteId ?? INVITE), {
      usedAt: serverTimestamp(),
      usedBy: uid,
      ...opts.invitePatch,
    });
  }
  if (!opts.skipAgreement) {
    batch.update(doc(db, opts.agreementId ?? AGREEMENT), {
      participantUids: arrayUnion(uid),
      'participants.client.uid': uid,
      'participants.client.displayName': 'Apodo Cliente',
      updatedAt: 7,
      ...opts.patch,
    });
  }
  return batch.commit();
}

describe('the link turns a visitor into the counterpart', () => {
  beforeEach(async () => {
    await seedInvited(env);
  });

  it('lets a visitor consume the invite and join in one batch', async () => {
    await assertSucceeds(join(VISITOR));
  });

  it('lets the new participant read the agreement afterwards, and nobody else', async () => {
    await assertFails(getDoc(doc(fsOf(env, VISITOR), AGREEMENT)));
    await join(VISITOR);
    await assertSucceeds(getDoc(doc(fsOf(env, VISITOR), AGREEMENT)));
    await assertFails(getDoc(doc(fsOf(env, STRANGER), AGREEMENT)));
  });

  it('refuses a second visitor with the same link', async () => {
    await join(VISITOR);
    await assertFails(join(STRANGER));
  });

  it('refuses the same visitor joining twice', async () => {
    await join(VISITOR);
    await assertFails(join(VISITOR));
  });

  it('refuses joining with an expired invite', async () => {
    await env.clearFirestore();
    await seedInvited(env, {}, { expiresAt: EXPIRED });
    await assertFails(join(VISITOR));
  });

  it('refuses the creator using their own invite', async () => {
    await assertFails(join(CREATOR));
  });

  it('refuses consuming the invite without joining', async () => {
    await assertFails(join(VISITOR, { skipAgreement: true }));
  });

  it('refuses joining without consuming the invite', async () => {
    await assertFails(join(VISITOR, { skipInvite: true }));
  });

  it('refuses adding a different uid than the one that consumed the invite', async () => {
    await assertFails(
      join(VISITOR, { patch: { participantUids: arrayUnion(STRANGER), 'participants.client.uid': STRANGER } }),
    );
  });

  it('refuses adding two uids at once', async () => {
    await assertFails(join(VISITOR, { patch: { participantUids: arrayUnion(VISITOR, STRANGER) } }));
  });

  it('refuses marking the invite as used by someone else', async () => {
    await assertFails(join(VISITOR, { invitePatch: { usedBy: STRANGER } }));
  });

  it('refuses a client-supplied usage time', async () => {
    await assertFails(join(VISITOR, { invitePatch: { usedAt: new Date(1_600_000_000_000) } }));
  });

  it.each([
    ['moving the status', { status: 'active' }],
    ['confirming in the same write', { 'participants.client.confirmedAt': serverTimestamp() }],
    ['claiming a signed proof level', { 'participants.client.proofLevel': 'signed' }],
    ['editing the terms', { terms: { ...TERMS, what: 'Otra cosa completamente distinta' } }],
    ['rewriting the content hash', { contentHash: 'd'.repeat(64) }],
    ['renaming the creator', { 'participants.provider.displayName': 'Otro Nombre' }],
    ['taking over the creator uid', { 'participants.provider.uid': VISITOR }],
    ['changing the invite hash', { inviteHash: hex64(0x999) }],
    ['moving the chain head', { chainHead: hex64(0x999) }],
    ['storing a phone number', { 'participants.client.phoneHash': '+51999999999' }],
    ['adding a field', { fingerprint: 'x' }],
  ])('refuses a join that also does %s', async (_label, patch) => {
    await assertFails(join(VISITOR, { patch }));
  });

  it('refuses using an invite of one agreement to join another', async () => {
    await seed(env, [
      [
        'agreements/a2',
        agreementFixture({
          status: 'invited',
          inviteHash: hex64(0xbbb),
          participants: { provider: signedProvider(), client: participant('client', null, 'Cliente Demo') },
        }),
      ],
      [`invites/${hex64(0xbbb)}`, inviteDoc({ agreementId: 'a2' })],
    ]);
    // The visitor consumes the invite of a1 but tries to join a2.
    await assertFails(join(VISITOR, { agreementId: 'agreements/a2' }));
  });

  it('refuses joining an agreement that is not waiting for the counterpart', async () => {
    await env.clearFirestore();
    await seedInvited(env, { status: 'cancelled' });
    await assertFails(join(VISITOR));
  });
});

// ---------- one tap ----------

function respond(
  uid: string,
  opts: {
    status?: 'active' | 'declined';
    kind?: string;
    patch?: Record<string, unknown>;
    skipEvent?: boolean;
    confirm?: boolean;
    proof?: string;
  } = {},
) {
  const status = opts.status ?? 'active';
  const db = fsOf(env, uid);
  const batch = writeBatch(db);
  const confirm = opts.confirm ?? status === 'active';
  batch.update(doc(db, AGREEMENT), {
    status,
    ...(confirm
      ? {
          'participants.client.confirmedAt': serverTimestamp(),
          'participants.client.proofLevel': opts.proof ?? 'confirmed',
        }
      : {}),
    chainHead: eventHash(4),
    updatedAt: 8,
    ...opts.patch,
  });
  if (!opts.skipEvent) {
    batch.set(
      doc(db, eventPath(4)),
      eventDoc(4, eventHash(3), opts.kind ?? (status === 'active' ? 'counterpart_confirmed' : 'counterpart_declined'), uid),
    );
  }
  return batch.commit();
}

describe('the counterpart confirms with one tap', () => {
  beforeEach(async () => {
    await seedJoined(env);
  });

  it('lets the counterpart confirm, with the event in the same batch', async () => {
    await assertSucceeds(respond(VISITOR));
  });

  it('lets the counterpart strengthen the proof with the fingerprint', async () => {
    await assertSucceeds(respond(VISITOR, { proof: 'signed' }));
  });

  it.each(['verified', 'reinforced', 'self-approved'])(
    'refuses a proof level of %s',
    async (proof) => {
      await assertFails(respond(VISITOR, { proof }));
    },
  );

  it('refuses the creator confirming for the counterpart', async () => {
    await assertFails(respond(CREATOR));
  });

  it('refuses the creator writing the counterpart confirmation time', async () => {
    await assertFails(
      updateDoc(doc(fsOf(env, CREATOR), AGREEMENT), {
        'participants.client.confirmedAt': serverTimestamp(),
        updatedAt: 8,
      }),
    );
  });

  it('refuses a stranger confirming', async () => {
    await assertFails(respond(STRANGER));
  });

  it('refuses the creator confirming by writing their own entry as if they were the counterpart', async () => {
    const db = fsOf(env, CREATOR);
    const batch = writeBatch(db);
    batch.update(doc(db, AGREEMENT), {
      status: 'active',
      'participants.provider.confirmedAt': serverTimestamp(),
      'participants.provider.proofLevel': 'confirmed',
      chainHead: eventHash(4),
      updatedAt: 8,
    });
    batch.set(doc(db, eventPath(4)), eventDoc(4, eventHash(3), 'counterpart_confirmed', CREATOR));
    await assertFails(batch.commit());
  });

  it('refuses a confirmation with no event', async () => {
    await assertFails(respond(VISITOR, { skipEvent: true }));
  });

  it('refuses a confirmation with the wrong kind of event', async () => {
    await assertFails(respond(VISITOR, { kind: 'note_added' }));
  });

  it('refuses a client-supplied confirmation time', async () => {
    await assertFails(
      respond(VISITOR, { patch: { 'participants.client.confirmedAt': new Date(1_600_000_000_000) } }),
    );
  });

  it('refuses touching the creator entry while confirming', async () => {
    await assertFails(respond(VISITOR, { patch: { 'participants.provider.proofLevel': 'verified' } }));
    await assertFails(respond(VISITOR, { patch: { 'participants.provider.displayName': 'Otro' } }));
  });

  it('refuses changing the terms while confirming', async () => {
    await assertFails(respond(VISITOR, { patch: { terms: { ...TERMS, amount: { minorUnits: 1, currency: 'PEN' } } } }));
  });

  it('refuses confirming twice', async () => {
    await respond(VISITOR);
    await assertFails(
      updateDoc(doc(fsOf(env, VISITOR), AGREEMENT), {
        'participants.client.confirmedAt': serverTimestamp(),
        updatedAt: 9,
      }),
    );
  });

  it('refuses confirming after the invite window closed', async () => {
    await env.clearFirestore();
    await seedJoined(env, {}, { expiresAt: EXPIRED });
    await assertFails(respond(VISITOR));
  });
});

describe('"No quiero confirmar"', () => {
  beforeEach(async () => {
    await seedJoined(env);
  });

  it('lets the counterpart decline, recorded as an event, with no explanation', async () => {
    await assertSucceeds(respond(VISITOR, { status: 'declined' }));
  });

  it('refuses a decline that also records a confirmation', async () => {
    await assertFails(respond(VISITOR, { status: 'declined', confirm: true }));
  });

  it('refuses a decline with no event', async () => {
    await assertFails(respond(VISITOR, { status: 'declined', skipEvent: true }));
  });

  it('refuses the creator declining on behalf of the counterpart', async () => {
    await assertFails(respond(CREATOR, { status: 'declined' }));
  });

  it('is final: nothing can change a declined agreement', async () => {
    await respond(VISITOR, { status: 'declined' });
    await assertFails(updateDoc(doc(fsOf(env, VISITOR), AGREEMENT), { status: 'active', updatedAt: 9 }));
    await assertFails(updateDoc(doc(fsOf(env, CREATOR), AGREEMENT), { status: 'cancelled', updatedAt: 9 }));
  });
});

describe('an invite that ran out', () => {
  it('lets the creator mark the agreement expired once the invite expired', async () => {
    await seedInvited(env, {}, { expiresAt: EXPIRED });
    await assertSucceeds(updateDoc(doc(fsOf(env, CREATOR), AGREEMENT), { status: 'expired', updatedAt: 9 }));
  });

  it('refuses marking it expired while the invite is still usable', async () => {
    await seedInvited(env);
    await assertFails(updateDoc(doc(fsOf(env, CREATOR), AGREEMENT), { status: 'expired', updatedAt: 9 }));
  });

  it('refuses the counterpart marking it expired', async () => {
    await seedJoined(env, {}, { expiresAt: EXPIRED });
    await assertFails(updateDoc(doc(fsOf(env, VISITOR), AGREEMENT), { status: 'expired', updatedAt: 9 }));
  });
});

// ---------- the whole story ----------

describe('the whole counterpart flow, start to finish', () => {
  it('invite, link, join, read, confirm', async () => {
    await seedSigned();
    await assertSucceeds(sendInvite(CREATOR));
    await assertSucceeds(getDoc(doc(fsOf(env, VISITOR), INVITE)));
    await assertSucceeds(join(VISITOR));
    await assertSucceeds(getDoc(doc(fsOf(env, VISITOR), AGREEMENT)));
    await assertSucceeds(respond(VISITOR));
  });

  it('invite, link, join, decline', async () => {
    await seedSigned();
    await assertSucceeds(sendInvite(CREATOR));
    await assertSucceeds(join(VISITOR));
    await assertSucceeds(respond(VISITOR, { status: 'declined' }));
  });
});
