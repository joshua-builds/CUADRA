/**
 * The counterpart link, open decision D2 option B (design-invites.md).
 *
 * Owner: [R]. A link carries a random token. The invite document id is the SHA-256 of that
 * token, so the database never holds a usable link. The token turns an anonymous visitor
 * into the counterpart exactly once, then one tap confirms or declines. The proof is weaker
 * than a fingerprint and the record says so (proofLevel 'confirmed').
 *
 * Every function takes its Firestore handle and uid explicitly. That keeps the module free
 * of the Firebase singletons, so the same code runs against the emulator in
 * tests/rules/invites-client.test.ts and is checked against the real security rules.
 *
 * The verification of a fingerprint signature is NOT done here or in the rules. In this demo
 * it happens in the browser (open decision D2 option A is the production answer).
 */
import {
  Timestamp,
  arrayUnion,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { sha256Hex } from '@/features/agreements/contentHash';
import { linkEvent } from '@/features/timeline/chain';
import type { AgreementEvent, Invite, ProofLevel, Role } from '@/shared/types';

/**
 * The rules refuse an invite that lasts more than 72 hours (D6). The client stays one hour
 * under, so a phone clock that runs a little fast does not get the invite refused.
 */
export const INVITE_TTL_MS = 71 * 3_600_000;

/** 128 bits. Guessing a link must not be feasible. */
export const TOKEN_BYTES = 16;

export interface InviteContext {
  db: Firestore;
  uid: string;
  /** Device clock in milliseconds. Injectable for tests. Untrusted: the server stamps the real time. */
  now?: () => number;
}

export class InviteUnavailableError extends Error {
  constructor() {
    super('The invite does not exist, ran out, or was already used by someone else.');
    this.name = 'InviteUnavailableError';
  }
}

export class InviteStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InviteStateError';
  }
}

const clock = (ctx: InviteContext): number => (ctx.now ?? Date.now)();

/** Base64url without padding, from random bytes. */
function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateToken(): string {
  const bytes = new Uint8Array(TOKEN_BYTES);
  globalThis.crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

/** The document id of an invite. Computed on the device: Firestore rules cannot hash. */
export function hashToken(token: string): Promise<string> {
  return sha256Hex(token);
}

export function inviteLink(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}/c/${token}`;
}

interface InviteRecord {
  agreementId: string;
  role: Role;
  expiresAt: Timestamp;
  usedAt: Timestamp | null;
  usedBy: string | null;
  createdBy: string;
}

function isPermissionDenied(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'permission-denied';
}

/** The last event of the chain, or null when there is none yet. Needed to link the next one. */
async function readChainTail(
  db: Firestore,
  agreementId: string,
  chainHead: string | null,
): Promise<Pick<AgreementEvent, 'seq' | 'hash'> | null> {
  if (chainHead === null) return null;
  const snap = await getDoc(doc(db, 'agreements', agreementId, 'events', chainHead));
  const seq = snap.data()?.seq;
  if (typeof seq !== 'number') throw new InviteStateError('The chain head does not point at an event.');
  return { seq, hash: chainHead };
}

async function buildEvent(
  ctx: InviteContext,
  agreementId: string,
  chainHead: string | null,
  kind: AgreementEvent['kind'],
  summary: string,
) {
  const previous = await readChainTail(ctx.db, agreementId, chainHead);
  const declaredAt = clock(ctx);
  const draft = { agreementId, kind, summary, actorUid: ctx.uid, declaredAt };
  const link = await linkEvent(draft, previous);
  return {
    id: link.hash,
    data: { ...draft, ...link, certifiedAt: serverTimestamp() },
  };
}

/**
 * The creator sends the invite. One batch: the invite document, the move to `invited`
 * with the new inviteHash, and the `invite_sent` event that moves the chain head.
 */
export async function createInvite(
  ctx: InviteContext,
  agreementId: string,
): Promise<{ token: string; invite: Invite }> {
  const agreementRef = doc(ctx.db, 'agreements', agreementId);
  const snap = await getDoc(agreementRef);
  const agreement = snap.data();
  if (!agreement) throw new InviteStateError('The agreement does not exist.');
  if (agreement.createdBy !== ctx.uid) throw new InviteStateError('Only the creator sends the invite.');
  if (agreement.status !== 'signed' && agreement.status !== 'expired') {
    throw new InviteStateError(`An invite cannot be sent while the agreement is ${String(agreement.status)}.`);
  }

  const creatorRole: Role = agreement.participants.provider.uid === ctx.uid ? 'provider' : 'client';
  const role: Role = creatorRole === 'provider' ? 'client' : 'provider';
  const token = generateToken();
  const hash = await hashToken(token);
  const expiresAtMs = clock(ctx) + INVITE_TTL_MS;
  const event = await buildEvent(
    ctx,
    agreementId,
    (agreement.chainHead as string | null) ?? null,
    'invite_sent',
    'Se envió el enlace de invitación.',
  );

  const batch = writeBatch(ctx.db);
  batch.set(doc(ctx.db, 'invites', hash), {
    agreementId,
    role,
    expiresAt: Timestamp.fromMillis(expiresAtMs),
    usedAt: null,
    usedBy: null,
    createdBy: ctx.uid,
    createdAt: serverTimestamp(),
  });
  batch.update(agreementRef, {
    status: 'invited',
    inviteHash: hash,
    chainHead: event.id,
    updatedAt: clock(ctx),
  });
  batch.set(doc(ctx.db, 'agreements', agreementId, 'events', event.id), event.data);
  await batch.commit();

  return { token, invite: { token, agreementId, expiresAt: expiresAtMs, usedAt: null, role } };
}

/** Reads an invite by its token. Null when it is missing, expired or used by someone else. */
export async function loadInvite(ctx: InviteContext, token: string): Promise<Invite | null> {
  const hash = await hashToken(token);
  let record: InviteRecord | undefined;
  try {
    record = (await getDoc(doc(ctx.db, 'invites', hash))).data() as InviteRecord | undefined;
  } catch (error) {
    // The rules answer "permission denied" for a missing, expired or foreign invite alike,
    // so a visitor cannot tell which one it was.
    if (isPermissionDenied(error)) return null;
    throw error;
  }
  if (!record) return null;
  return {
    token,
    agreementId: record.agreementId,
    expiresAt: record.expiresAt.toMillis(),
    usedAt: record.usedAt === null ? null : record.usedAt.toMillis(),
    role: record.role,
  };
}

/**
 * The link turns this visitor into the counterpart. One batch: consume the invite and add
 * the visitor to the agreement. The visitor cannot read the agreement yet, so the write is
 * a set of field updates and never reads it first. Returns the agreement id.
 */
export async function joinFromLink(
  ctx: InviteContext,
  token: string,
  displayName: string | null,
): Promise<string> {
  // The creator already typed a name for this side. A nickname given here replaces it.
  const name = displayName === null ? null : displayName.trim();
  if (name !== null && (name.length < 1 || name.length > 120)) {
    throw new InviteStateError('Choose a name of 1 to 120 characters.');
  }
  const hash = await hashToken(token);
  const inviteRef = doc(ctx.db, 'invites', hash);

  let record: InviteRecord | undefined;
  try {
    record = (await getDoc(inviteRef)).data() as InviteRecord | undefined;
  } catch (error) {
    if (isPermissionDenied(error)) throw new InviteUnavailableError();
    throw error;
  }
  if (!record) throw new InviteUnavailableError();
  // Same session coming back: already the counterpart, nothing to consume.
  if (record.usedBy === ctx.uid) return record.agreementId;

  const batch = writeBatch(ctx.db);
  batch.update(inviteRef, { usedAt: serverTimestamp(), usedBy: ctx.uid });
  batch.update(doc(ctx.db, 'agreements', record.agreementId), {
    participantUids: arrayUnion(ctx.uid),
    [`participants.${record.role}.uid`]: ctx.uid,
    ...(name === null ? {} : { [`participants.${record.role}.displayName`]: name }),
    updatedAt: clock(ctx),
  });
  try {
    await batch.commit();
  } catch (error) {
    if (isPermissionDenied(error)) throw new InviteUnavailableError();
    throw error;
  }
  return record.agreementId;
}

async function respond(
  ctx: InviteContext,
  agreementId: string,
  role: Role,
  outcome: { status: 'active'; proof: ProofLevel } | { status: 'declined' },
): Promise<void> {
  const agreementRef = doc(ctx.db, 'agreements', agreementId);
  const agreement = (await getDoc(agreementRef)).data();
  if (!agreement) throw new InviteStateError('The agreement does not exist.');
  if (agreement.status !== 'invited') {
    throw new InviteStateError(`The agreement is ${String(agreement.status)} and is no longer waiting for an answer.`);
  }
  if (agreement.participants[role].uid !== ctx.uid) {
    throw new InviteStateError('This session is not the counterpart of the agreement.');
  }

  const confirmed = outcome.status === 'active';
  const event = await buildEvent(
    ctx,
    agreementId,
    (agreement.chainHead as string | null) ?? null,
    confirmed ? 'counterpart_confirmed' : 'counterpart_declined',
    confirmed
      ? outcome.proof === 'signed'
        ? 'La otra parte confirmó con su huella.'
        : 'La otra parte confirmó con un toque.'
      : 'La otra parte eligió no confirmar.',
  );

  const batch = writeBatch(ctx.db);
  batch.update(agreementRef, {
    status: outcome.status,
    ...(outcome.status === 'active'
      ? {
          [`participants.${role}.confirmedAt`]: serverTimestamp(),
          [`participants.${role}.proofLevel`]: outcome.proof,
        }
      : {}),
    chainHead: event.id,
    updatedAt: clock(ctx),
  });
  batch.set(doc(ctx.db, 'agreements', agreementId, 'events', event.id), event.data);
  await batch.commit();
}

/**
 * "Sí, estoy de acuerdo". One tap. The first call also joins, so a visitor who already
 * opened the link goes straight to the confirmation. `proof` is 'confirmed' for the plain
 * tap and 'signed' when the fingerprint was added; the rules cannot verify the signature.
 */
export async function confirmFromLink(
  ctx: InviteContext,
  token: string,
  displayName: string | null,
  proof: Extract<ProofLevel, 'confirmed' | 'signed'> = 'confirmed',
): Promise<string> {
  const agreementId = await joinFromLink(ctx, token, displayName);
  const invite = await loadInvite(ctx, token);
  if (!invite) throw new InviteUnavailableError();
  await respond(ctx, agreementId, invite.role, { status: 'active', proof });
  return agreementId;
}

/**
 * "No quiero confirmar". One tap, no explanation asked and none stored: a person who is
 * refusing should not have to justify it. The refusal is recorded as an event.
 */
export async function declineFromLink(
  ctx: InviteContext,
  token: string,
  displayName: string | null = null,
): Promise<string> {
  const agreementId = await joinFromLink(ctx, token, displayName);
  const invite = await loadInvite(ctx, token);
  if (!invite) throw new InviteUnavailableError();
  await respond(ctx, agreementId, invite.role, { status: 'declined' });
  return agreementId;
}
