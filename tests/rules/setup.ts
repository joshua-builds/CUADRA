/**
 * Shared harness for the security rules tests.
 *
 * These run against the emulator, not a real project. The emulator does not
 * evaluate App Check, so `request.app` is treated as present; the attestation
 * requirement is verified in staging instead. Everything else here is the same
 * code path production uses.
 *
 * Fixtures use synthetic ids and nicknames only. No real name, phone or address.
 */
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';

// emulators:exec sets GCLOUD_PROJECT. Using the same id avoids single-project-mode warnings.
export const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'cuadra-ai';

export async function createEnv(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
    storage: {
      rules: readFileSync('storage.rules', 'utf8'),
      host: '127.0.0.1',
      port: 9199,
    },
  });
}

/** A deterministic lowercase 64-character hex string. Rules check shape, not content. */
export function hex64(n: number): string {
  return n.toString(16).padStart(64, '0');
}

export const SHA256_FIXTURE = 'a'.repeat(64);

// Actors. The creator is the worker (provider). The counterpart is the client.
export const CREATOR = 'creator-uid';
export const VISITOR = 'visitor-uid';
export const STRANGER = 'stranger-uid';

export const AGREEMENT_ID = 'a1';
export const AGREEMENT = `agreements/${AGREEMENT_ID}`;
export const INVITE_HASH = hex64(0xabc);
export const INVITE = `invites/${INVITE_HASH}`;
export const CONSENT_ID = 'consent-1';

const NOW = 1_700_000_000_000;
export const PAST = Timestamp.fromMillis(NOW);
export const FUTURE = Timestamp.fromMillis(Date.now() + 48 * 3_600_000);
export const EXPIRED = Timestamp.fromMillis(Date.now() - 3_600_000);

export const TERMS = {
  what: 'Pintar dos cuartos del segundo piso',
  amount: { minorUnits: 85_000, currency: 'PEN' },
  deadline: '2026-12-20',
  includes: ['pintura', 'mano de obra'],
  excludes: ['andamios'],
  place: 'San Juan de Lurigancho',
};

export function participant(role: 'provider' | 'client', uid: string | null, name: string) {
  return {
    uid,
    role,
    displayName: name,
    phoneHash: null,
    proofLevel: 'confirmed',
    confirmedAt: null,
  };
}

/** A stored agreement, as it looks after the server accepted it. */
export function agreementFixture(overrides: Record<string, unknown> = {}) {
  return {
    status: 'draft',
    terms: TERMS,
    participants: {
      provider: participant('provider', CREATOR, 'Maestro Demo'),
      client: participant('client', null, 'Cliente Demo'),
    },
    participantUids: [CREATOR],
    contentHash: SHA256_FIXTURE,
    chainHead: null,
    declaredAt: NOW,
    certifiedAt: PAST,
    createdBy: CREATOR,
    updatedAt: NOW,
    consentId: null,
    inviteHash: null,
    ...overrides,
  };
}

/** The same agreement after the counterpart joined through the link. */
export function joinedParticipants(confirmedAt: Timestamp | null = null) {
  return {
    provider: { ...participant('provider', CREATOR, 'Maestro Demo'), proofLevel: 'signed', confirmedAt: PAST },
    client: { ...participant('client', VISITOR, 'Cliente Demo'), confirmedAt },
  };
}

/** What a client sends to create an agreement. certifiedAt is the server clock. */
export function newAgreementInput(overrides: Record<string, unknown> = {}) {
  return { ...agreementFixture(), certifiedAt: serverTimestamp(), ...overrides };
}

export function eventDoc(
  seq: number,
  prevHash: string | null,
  kind: string,
  actorUid: string = CREATOR,
  stamp: unknown = serverTimestamp(),
) {
  return {
    agreementId: AGREEMENT_ID,
    seq,
    kind,
    summary: `Evento ${seq}`,
    actorUid,
    declaredAt: NOW + seq,
    certifiedAt: stamp,
    prevHash,
    hash: hex64(0x1000 + seq),
  };
}

export const eventHash = (seq: number): string => hex64(0x1000 + seq);
export const eventPath = (seq: number): string => `${AGREEMENT}/events/${eventHash(seq)}`;

export function inviteDoc(overrides: Record<string, unknown> = {}) {
  return {
    agreementId: AGREEMENT_ID,
    role: 'client',
    expiresAt: FUTURE,
    usedAt: null,
    usedBy: null,
    createdBy: CREATOR,
    createdAt: PAST,
    ...overrides,
  };
}

/** Writes with the rules switched off. Only for building the starting state of a test. */
export async function seed(
  env: RulesTestEnvironment,
  entries: ReadonlyArray<readonly [string, Record<string, unknown>]>,
): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [path, data] of entries) await setDoc(doc(db, path), data);
  });
}

/** The consent the creator gave before capturing anything. */
export const consentEntry = [
  `users/${CREATOR}/consents/${CONSENT_ID}`,
  { noticeVersion: 'v1', acceptedAt: PAST, heard: true, channel: 'audio', locale: 'es' },
] as const;

/** The first three events of a normal agreement, so the chain has a head to point at. */
export function chainEntries(upTo: 1 | 2 | 3): Array<readonly [string, Record<string, unknown>]> {
  const kinds = ['consent_given', 'signed', 'invite_sent'];
  const entries: Array<readonly [string, Record<string, unknown>]> = [];
  for (let seq = 1; seq <= upTo; seq++) {
    entries.push([
      eventPath(seq),
      eventDoc(seq, seq === 1 ? null : eventHash(seq - 1), kinds[seq - 1] ?? 'note_added', CREATOR, PAST),
    ]);
  }
  return entries;
}

/** An agreement already invited, with its chain, consent and a usable invite. */
export async function seedInvited(
  env: RulesTestEnvironment,
  overrides: Record<string, unknown> = {},
  invite: Record<string, unknown> = {},
): Promise<void> {
  await seed(env, [
    consentEntry,
    ...chainEntries(3),
    [
      AGREEMENT,
      agreementFixture({
        status: 'invited',
        consentId: CONSENT_ID,
        inviteHash: INVITE_HASH,
        chainHead: eventHash(3),
        participants: {
          provider: { ...participant('provider', CREATOR, 'Maestro Demo'), proofLevel: 'signed', confirmedAt: PAST },
          client: participant('client', null, 'Cliente Demo'),
        },
        ...overrides,
      }),
    ],
    [INVITE, inviteDoc(invite)],
  ]);
}

/** Same, after the visitor joined: both uids are participants and the invite is used. */
export async function seedJoined(
  env: RulesTestEnvironment,
  overrides: Record<string, unknown> = {},
  invite: Record<string, unknown> = {},
): Promise<void> {
  await seedInvited(
    env,
    {
      participantUids: [CREATOR, VISITOR],
      participants: joinedParticipants(null),
      ...overrides,
    },
    { usedAt: PAST, usedBy: VISITOR, ...invite },
  );
}

export const fsOf = (env: RulesTestEnvironment, uid: string | null) =>
  (uid === null ? env.unauthenticatedContext() : env.authenticatedContext(uid)).firestore();
