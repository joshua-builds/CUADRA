/**
 * The client code in src/features/confirmation/invites.ts, run against the real security
 * rules. This is what proves the two halves agree: every batch the client builds is
 * accepted by the rules, and the chain it writes verifies with verifyChain.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, Timestamp, type Firestore } from 'firebase/firestore';
import {
  InviteStateError,
  InviteUnavailableError,
  confirmFromLink,
  createInvite,
  declineFromLink,
  hashToken,
  joinFromLink,
  loadInvite,
  type InviteContext,
} from '@/features/confirmation/invites';
import { linkEvent, verifyChain } from '@/features/timeline/chain';
import type { AgreementEvent } from '@/shared/types';
import {
  AGREEMENT,
  AGREEMENT_ID,
  CONSENT_ID,
  CREATOR,
  EXPIRED,
  STRANGER,
  VISITOR,
  agreementFixture,
  consentEntry,
  createEnv,
  fsOf,
  inviteDoc,
  participant,
  seed,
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

const NOW = 1_700_000_000_000;

const ctx = (uid: string): InviteContext => ({
  db: fsOf(env, uid) as unknown as Firestore,
  uid,
  now: () => Date.now(),
});

/** A signed agreement with a REAL hash chain (two events), so verifyChain can run at the end. */
async function seedSignedWithRealChain(status: 'signed' | 'expired' = 'signed', inviteHash: string | null = null) {
  const e1 = await linkEvent(
    { agreementId: AGREEMENT_ID, kind: 'consent_given', summary: 'Aceptó el aviso.', actorUid: CREATOR, declaredAt: NOW },
    null,
  );
  const e2 = await linkEvent(
    { agreementId: AGREEMENT_ID, kind: 'signed', summary: 'Firmó con su huella.', actorUid: CREATOR, declaredAt: NOW + 1 },
    e1,
  );
  const stored = (seq: number, kind: string, summary: string, declaredAt: number, link: typeof e1, actor = CREATOR) => ({
    agreementId: AGREEMENT_ID,
    seq,
    kind,
    summary,
    actorUid: actor,
    declaredAt,
    certifiedAt: Timestamp.fromMillis(NOW),
    prevHash: link.prevHash,
    hash: link.hash,
  });
  await seed(env, [
    consentEntry,
    [`${AGREEMENT}/events/${e1.hash}`, stored(1, 'consent_given', 'Aceptó el aviso.', NOW, e1)],
    [`${AGREEMENT}/events/${e2.hash}`, stored(2, 'signed', 'Firmó con su huella.', NOW + 1, e2)],
    [
      AGREEMENT,
      agreementFixture({
        status,
        consentId: CONSENT_ID,
        chainHead: e2.hash,
        inviteHash,
        participants: {
          provider: {
            ...participant('provider', CREATOR, 'Maestro Demo'),
            proofLevel: 'signed',
            confirmedAt: Timestamp.fromMillis(NOW),
          },
          client: participant('client', null, 'Cliente Demo'),
        },
      }),
    ],
  ]);
}

async function readChain(uid: string) {
  const snap = await getDocs(collection(fsOf(env, uid) as unknown as Firestore, `${AGREEMENT}/events`));
  const events = snap.docs.map((d) => d.data() as unknown as AgreementEvent);
  const head = (await getDoc(doc(fsOf(env, uid) as unknown as Firestore, AGREEMENT))).data()?.chainHead as string;
  return { events, head };
}

describe('the creator sends the invite', () => {
  beforeEach(async () => {
    await seedSignedWithRealChain();
  });

  it('stores only the hash of the token, never the token', async () => {
    const { token, invite } = await createInvite(ctx(CREATOR), AGREEMENT_ID);
    const hash = await hashToken(token);
    await env.withSecurityRulesDisabled(async (c) => {
      const raw = (await getDoc(doc(c.firestore() as unknown as Firestore, `invites/${hash}`))).data();
      expect(raw).toBeDefined();
      expect(Object.keys(raw ?? {}).sort()).toEqual(
        ['agreementId', 'createdAt', 'createdBy', 'expiresAt', 'role', 'usedAt', 'usedBy'].sort(),
      );
      expect(JSON.stringify(raw)).not.toContain(token);
      expect(raw?.role).toBe('client');
      expect(raw?.usedAt).toBeNull();
    });
    expect(invite.token).toBe(token);
    expect(invite.role).toBe('client');
    expect(invite.usedAt).toBeNull();
  });

  it('moves the agreement to invited and records an event that extends the chain', async () => {
    const { token } = await createInvite(ctx(CREATOR), AGREEMENT_ID);
    const agreement = (await getDoc(doc(fsOf(env, CREATOR) as unknown as Firestore, AGREEMENT))).data();
    expect(agreement?.status).toBe('invited');
    expect(agreement?.inviteHash).toBe(await hashToken(token));
    const { events, head } = await readChain(CREATOR);
    expect(events.map((e) => e.kind).sort()).toEqual(['consent_given', 'invite_sent', 'signed']);
    expect(await verifyChain(events, head)).toEqual({ valid: true, brokenAtSeq: null });
  });

  it('refuses anyone but the creator', async () => {
    await expect(createInvite(ctx(STRANGER), AGREEMENT_ID)).rejects.toThrow();
  });

  it('refuses an agreement that is not signed', async () => {
    await env.clearFirestore();
    await seed(env, [[AGREEMENT, agreementFixture({ status: 'in_review' })]]);
    await expect(createInvite(ctx(CREATOR), AGREEMENT_ID)).rejects.toBeInstanceOf(InviteStateError);
  });

  it('can be re-issued after the first invite expired, and the old link stops working', async () => {
    await env.clearFirestore();
    const oldHash = await hashToken('token-viejo-que-ya-vencio');
    await seedSignedWithRealChain('expired', oldHash);
    await seed(env, [[`invites/${oldHash}`, inviteDoc({ expiresAt: EXPIRED })]]);
    const { token } = await createInvite(ctx(CREATOR), AGREEMENT_ID);
    expect(await loadInvite(ctx(VISITOR), token)).not.toBeNull();
    await expect(joinFromLink(ctx(VISITOR), 'token-viejo-que-ya-vencio', null)).rejects.toBeInstanceOf(
      InviteUnavailableError,
    );
  });
});

describe('the counterpart opens the link', () => {
  let token: string;

  beforeEach(async () => {
    await seedSignedWithRealChain();
    token = (await createInvite(ctx(CREATOR), AGREEMENT_ID)).token;
  });

  it('loads the invite from the token alone', async () => {
    const invite = await loadInvite(ctx(VISITOR), token);
    expect(invite?.agreementId).toBe(AGREEMENT_ID);
    expect(invite?.role).toBe('client');
    expect(invite?.usedAt).toBeNull();
  });

  it('answers null for a token that does not exist', async () => {
    expect(await loadInvite(ctx(VISITOR), 'AAAAAAAAAAAAAAAAAAAAAA')).toBeNull();
  });

  it('confirms with one tap: joins, becomes active, and the chain still verifies', async () => {
    expect(await confirmFromLink(ctx(VISITOR), token, 'Apodo Cliente')).toBe(AGREEMENT_ID);

    const agreement = (await getDoc(doc(fsOf(env, VISITOR) as unknown as Firestore, AGREEMENT))).data();
    expect(agreement?.status).toBe('active');
    expect(agreement?.participantUids).toEqual([CREATOR, VISITOR]);
    expect(agreement?.participants.client.uid).toBe(VISITOR);
    expect(agreement?.participants.client.displayName).toBe('Apodo Cliente');
    expect(agreement?.participants.client.proofLevel).toBe('confirmed');
    expect(agreement?.participants.client.confirmedAt).toBeInstanceOf(Timestamp);
    // The creator entry is untouched.
    expect(agreement?.participants.provider.uid).toBe(CREATOR);

    const { events, head } = await readChain(CREATOR);
    expect(events.map((e) => e.kind).sort()).toEqual(
      ['consent_given', 'counterpart_confirmed', 'invite_sent', 'signed'].sort(),
    );
    expect(await verifyChain(events, head)).toEqual({ valid: true, brokenAtSeq: null });
  });

  it('records the fingerprint as a stronger proof when the caller asks for it', async () => {
    await confirmFromLink(ctx(VISITOR), token, null, 'signed');
    const agreement = (await getDoc(doc(fsOf(env, VISITOR) as unknown as Firestore, AGREEMENT))).data();
    expect(agreement?.participants.client.proofLevel).toBe('signed');
    // No nickname given: the name the creator typed stays.
    expect(agreement?.participants.client.displayName).toBe('Cliente Demo');
  });

  it('declines with one tap, records it as evidence and stores no reason', async () => {
    await declineFromLink(ctx(VISITOR), token);
    const agreement = (await getDoc(doc(fsOf(env, VISITOR) as unknown as Firestore, AGREEMENT))).data();
    expect(agreement?.status).toBe('declined');
    expect(agreement?.participants.client.confirmedAt).toBeNull();
    const { events, head } = await readChain(CREATOR);
    const last = events.find((e) => e.kind === 'counterpart_declined');
    expect(last).toBeDefined();
    expect(Object.keys(last ?? {})).not.toContain('reason');
    expect(await verifyChain(events, head)).toEqual({ valid: true, brokenAtSeq: null });
  });

  it('refuses a second visitor with the same link', async () => {
    await confirmFromLink(ctx(VISITOR), token, null);
    await expect(confirmFromLink(ctx(STRANGER), token, null)).rejects.toBeInstanceOf(InviteUnavailableError);
  });

  it('lets the same visitor open the link again, but not confirm twice', async () => {
    await joinFromLink(ctx(VISITOR), token, null);
    expect(await joinFromLink(ctx(VISITOR), token, null)).toBe(AGREEMENT_ID);
    await confirmFromLink(ctx(VISITOR), token, null);
    await expect(confirmFromLink(ctx(VISITOR), token, null)).rejects.toBeInstanceOf(InviteStateError);
  });

  it('refuses to answer after a decline', async () => {
    await declineFromLink(ctx(VISITOR), token);
    await expect(confirmFromLink(ctx(VISITOR), token, null)).rejects.toBeInstanceOf(InviteStateError);
  });

  it('refuses a blank or oversized nickname before touching the database', async () => {
    await expect(joinFromLink(ctx(VISITOR), token, '   ')).rejects.toBeInstanceOf(InviteStateError);
    await expect(joinFromLink(ctx(VISITOR), token, 'x'.repeat(121))).rejects.toBeInstanceOf(InviteStateError);
  });
});

describe('an invite that ran out', () => {
  it('cannot be loaded or used', async () => {
    await seedSignedWithRealChain('signed');
    const { token } = await createInvite(ctx(CREATOR), AGREEMENT_ID);
    const hash = await hashToken(token);
    await seed(env, [[`invites/${hash}`, inviteDoc({ expiresAt: EXPIRED })]]);
    expect(await loadInvite(ctx(VISITOR), token)).toBeNull();
    await expect(confirmFromLink(ctx(VISITOR), token, null)).rejects.toBeInstanceOf(InviteUnavailableError);
  });
});
