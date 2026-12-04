/**
 * Confirmation, on both sides.
 *
 * Owner: [R].
 *
 * Creator: WebAuthn with the device fingerprint. The challenge embeds the
 * agreement's content hash, which is what ties the signature to this exact text
 * rather than to a login moment.
 *
 * Counterpart: a single-use link, no account, one tap. The proof is weaker and
 * the record says so. That trade is deliberate: a confirmed agreement with a
 * weaker proof beats a perfect one nobody ever confirmed.
 *
 * See .kiro/specs/constancia-y-huella/.
 */
import type { Invite, ProofLevel } from '@/shared/types';
import { hasPlatformAuthenticator, isWebAuthnSupported } from '@/lib/webauthnConfig';

import * as invites from './invites';

export { hasPlatformAuthenticator, isWebAuthnSupported };
export { InviteStateError, InviteUnavailableError, inviteLink } from './invites';

export interface SignatureResult {
  credentialId: string;
  /** Base64url signature over the challenge that contains the content hash. */
  signature: string;
  proofLevel: ProofLevel;
  signedAt: number;
}

export async function registerPasskey(_uid: string, _displayName: string): Promise<string> {
  throw new Error('Not implemented: .kiro/specs/constancia-y-huella/tasks.md');
}

export async function signAgreement(
  _agreementId: string,
  _contentHash: string,
): Promise<SignatureResult> {
  throw new Error('Not implemented: .kiro/specs/constancia-y-huella/tasks.md');
}

/**
 * The session this device uses. The counterpart has no account: Firebase Anonymous Auth gives
 * them a uid so the rules can tell them apart. The Firebase singletons are loaded on demand,
 * so importing this module does not need the Firebase environment variables.
 */
async function session(): Promise<invites.InviteContext> {
  const { db, auth } = await import('@/lib/firebase');
  const { signInAnonymously } = await import('firebase/auth');
  const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
  return { db, uid: user.uid };
}

/**
 * Builds the single-use link. The token carries 128 bits of entropy and is returned once:
 * only its SHA-256 is stored, so it cannot be recovered later.
 */
export async function createInvite(agreementId: string): Promise<Invite> {
  return (await invites.createInvite(await session(), agreementId)).invite;
}

export async function loadInvite(token: string): Promise<Invite | null> {
  return invites.loadInvite(await session(), token);
}

/**
 * "Sí, estoy de acuerdo". One tap, no account. Pass proof: 'signed' only after the
 * fingerprint ceremony succeeded. Returns the agreement id.
 */
export async function confirmFromLink(
  token: string,
  displayName: string | null,
  proof: Extract<ProofLevel, 'confirmed' | 'signed'> = 'confirmed',
): Promise<string> {
  return invites.confirmFromLink(await session(), token, displayName, proof);
}

/**
 * "No quiero confirmar". A refusal is recorded, not discarded: it is evidence in its own
 * right. No reason is asked for and none is stored.
 */
export async function declineFromLink(token: string): Promise<string> {
  return invites.declineFromLink(await session(), token);
}