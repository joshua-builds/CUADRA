/**
 * Content hash of an agreement's terms.
 *
 * Owner: [J]. The hash is embedded in the WebAuthn challenge, so it ties a
 * confirmation to this exact text. Two phones must produce the same hash for the
 * same terms, and the format must never change silently: a change here makes
 * every stored hash unverifiable. If the format has to change, bump
 * CANONICAL_VERSION and keep the old serializer so old records still verify.
 *
 * Canonical form (version 1):
 *   - A version line, then one JSON document with a fixed key order:
 *     what, amount, deadline, includes, excludes, place.
 *   - Text is trimmed and normalised to Unicode NFC, so the same word typed on two
 *     keyboards hashes the same.
 *   - Absent values are explicit `null`. An empty string is not the same as null.
 *   - Lists keep their order. Order is part of what the user wrote.
 *   - Money is `{ minorUnits, currency }` with an integer, never a float.
 *   - Keys the type does not declare are ignored, so stray fields cannot change
 *     the hash.
 */
import type { DraftTerms, Money } from '@/shared/types';

export const CANONICAL_VERSION = 'cuadra.terms.v1';

export class CanonicalizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CanonicalizationError';
  }
}

function text(value: string): string {
  return value.trim().normalize('NFC');
}

function nullableText(value: string | null): string | null {
  return value === null ? null : text(value);
}

function money(value: Money | null): { minorUnits: number; currency: string } | null {
  if (value === null) return null;
  if (!Number.isSafeInteger(value.minorUnits) || value.minorUnits < 0) {
    throw new CanonicalizationError('Amount must be a non-negative integer of minor units.');
  }
  if (value.currency !== 'PEN' && value.currency !== 'USD') {
    throw new CanonicalizationError('Unsupported currency.');
  }
  return { minorUnits: value.minorUnits, currency: value.currency };
}

/**
 * The exact string that gets hashed. Exported so tests can pin the format.
 * Keys are written in a fixed order by building the object literal explicitly,
 * not by sorting at runtime, so the order is visible in the code.
 */
export function canonicalizeTerms(terms: DraftTerms): string {
  const body = {
    what: text(terms.what),
    amount: money(terms.amount),
    deadline: nullableText(terms.deadline),
    includes: terms.includes.map(text),
    excludes: terms.excludes.map(text),
    place: nullableText(terms.place),
  };
  return `${CANONICAL_VERSION}\n${JSON.stringify(body)}`;
}

/** Lowercase hex SHA-256 of the UTF-8 bytes of `input`. */
export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** SHA-256 over the canonically serialised terms. */
export async function computeContentHash(terms: DraftTerms): Promise<string> {
  return sha256Hex(canonicalizeTerms(terms));
}
