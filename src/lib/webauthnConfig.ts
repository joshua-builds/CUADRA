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

// [R] The relying party id comes from VITE_WEBAUTHN_RP_ID and has no default. It was
// a constant with a hidden 'localhost' fallback (RP_ID). It is now read when called,
// not when the file loads, so a missing variable fails where it is used and does not
// stop every module that imports this file from loading.
const RP_ID_VARIABLE = 'VITE_WEBAUTHN_RP_ID';

/** A bare domain: labels of letters, digits and inner hyphens, separated by dots. */
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * The WebAuthn relying party id: the domain the passkey is bound to, with no
 * scheme, no port and no path. "localhost" is valid. Throws a clear error when the
 * variable is missing or is not a bare domain, and never falls back to a value.
 */
export function getRpId(value: string | undefined = import.meta.env.VITE_WEBAUTHN_RP_ID): string {
  const rpId = value?.trim();
  if (!rpId) throw new Error(`Missing environment variable ${RP_ID_VARIABLE}. Copy .env.example.`);
  if (!DOMAIN.test(rpId) || IPV4.test(rpId)) {
    throw new Error(
      `Invalid ${RP_ID_VARIABLE}: use only the domain, with no scheme, port or path ` +
        '(for example "localhost" or "cuadra.pe"). An IP address is not allowed.',
    );
  }
  return rpId;
}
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