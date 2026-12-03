/**
 * WebAuthn parameters.
 *
 * Owner: [A]. The ceremony itself lives in src/features/confirmation.
 *
 * What the fingerprint proves: the private key held in this device's secure
 * hardware was unlocked by the biometric registered on it, and it signed a
 * challenge that embeds the record hash. That binds the signature to this exact
 * content and removes "that was not me" as a defence.
 *
 * What it does not prove: the person's legal identity. That is established once
 * at sign-up, by a separate and weaker means. And this is not a digital
 * signature under Peru's IOFE framework. See .kiro/steering/security-privacy.md.
 */

export const RP_ID: string = import.meta.env.VITE_WEBAUTHN_RP_ID ?? 'localhost';
export const RP_NAME: string = import.meta.env.VITE_WEBAUTHN_RP_NAME ?? 'Cuadra';

/** ES256 first, RS256 as a fallback for older authenticators. */
export const PUB_KEY_ALGORITHMS: readonly number[] = [-7, -257];

export const REGISTRATION_SELECTION: AuthenticatorSelectionCriteria = {
  // Platform authenticator: the fingerprint sensor already in the phone. No
  // extra hardware, which is the whole point for this audience.
  authenticatorAttachment: 'platform',
  // The biometric must actually be checked, not merely present.
  userVerification: 'required',
  residentKey: 'preferred',
};

export const ASSERTION_TIMEOUT_MS = 60_000;

export function isWebAuthnSupported(): boolean {
  return (
    typeof globalThis.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'credentials' in navigator
  );
}

export async function hasPlatformAuthenticator(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}