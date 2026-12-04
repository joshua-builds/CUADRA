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
 * See .kiro/specs/fingerprint-confirmation/ and
 * .kiro/specs/counterpart-confirmation/.
 */
import type { Invite, ProofLevel } from '@/shared/types';
import { hasPlatformAuthenticator, isWebAuthnSupported } from '@/lib/webauthnConfig';

export { hasPlatformAuthenticator, isWebAuthnSupported };

export interface SignatureResult {
  credentialId: string;
  /** Base64url signature over the challenge that contains the content hash. */
  signature: string;
  proofLevel: ProofLevel;
  signedAt: number;
}

export async function registerPasskey(_uid: string, _displayName: string): Promise<string> {
  throw new Error('Not implemented: .kiro/specs/fingerprint-confirmation/tasks.md');
}

export async function signAgreement(
  _agreementId: string,
  _contentHash: string,
): Promise<SignatureResult> {
  throw new Error('Not implemented: .kiro/specs/fingerprint-confirmation/tasks.md');
}

/** Builds the single-use WhatsApp link. Token carries at least 128 bits of entropy. */
export async function createInvite(_agreementId: string): Promise<Invite> {
  throw new Error('Not implemented: .kiro/specs/counterpart-confirmation/tasks.md');
}

export async function loadInvite(_token: string): Promise<Invite | null> {
  throw new Error('Not implemented: .kiro/specs/counterpart-confirmation/tasks.md');
}

export async function confirmFromLink(_token: string, _displayName: string): Promise<void> {
  throw new Error('Not implemented: .kiro/specs/counterpart-confirmation/tasks.md');
}

/** A refusal is recorded, not discarded. It is evidence in its own right. */
export async function declineFromLink(_token: string, _reason: string | null): Promise<void> {
  throw new Error('Not implemented: .kiro/specs/counterpart-confirmation/tasks.md');
}