/**
 * Shared harness for the security rules tests.
 *
 * These run against the emulator, not a real project. The emulator does not
 * evaluate App Check, so `request.app` is treated as present; the attestation
 * requirement is verified in staging instead. Everything else here is the same
 * code path production uses.
 */
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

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

export const SHA256_FIXTURE = 'a'.repeat(64);

export function agreementFixture(overrides: Record<string, unknown> = {}) {
  return {
    status: 'draft',
    terms: {
      what: 'Pintar dos cuartos del segundo piso',
      amount: { minorUnits: 85000, currency: 'PEN' },
      deadline: '2025-12-20',
      includes: ['pintura', 'mano de obra'],
      excludes: ['andamios'],
      place: 'San Juan de Lurigancho',
    },
    participants: [],
    participantUids: ['creator-uid'],
    contentHash: SHA256_FIXTURE,
    chainHead: null,
    declaredAt: 1_700_000_000_000,
    // The rules read certifiedAt on every update, so a stored agreement must have one.
    certifiedAt: new Date(1_700_000_000_000),
    createdBy: 'creator-uid',
    updatedAt: 1_700_000_000_000,
  ...overrides,
  };
}