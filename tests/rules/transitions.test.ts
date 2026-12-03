import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AGREEMENT_TRANSITIONS } from '@/shared/transitions';

/**
 * The transition table is written twice: once in TypeScript for the client and
 * once in firestore.rules for enforcement. Two copies drift, so this test reads
 * the rules file and compares them.
 */
describe('transition table parity', () => {
  const rules = readFileSync('firestore.rules', 'utf8');

  it('declares every client state in the rules', () => {
    for (const state of Object.keys(AGREEMENT_TRANSITIONS)) {
      expect(rules, `state "${state}" is missing from firestore.rules`).toContain(`'${state}':`);
    }
  });

  it('lists the same destinations for each state', () => {
    for (const [from, destinations] of Object.entries(AGREEMENT_TRANSITIONS)) {
      const line = rules
        .split('\n')
        .find((l) => l.trim().startsWith(`'${from}':`));

      expect(line, `no rules entry for "${from}"`).toBeDefined();

      for (const to of destinations) {
        expect(line, `"${from}" -> "${to}" is missing from firestore.rules`).toContain(`'${to}'`);
      }
    }
  });
});