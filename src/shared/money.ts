/**
 * Money helpers.
 *
 * Owner: [J]. Amounts are integers of minor units (céntimos), never floats.
 */
import type { Money } from './types';

const SYMBOL: Record<Money['currency'], string> = { PEN: 'S/', USD: 'US$' };

export function toMinorUnits(major: number): number {
  return Math.round(major * 100);
}

export function formatMoney({ minorUnits, currency }: Money): string {
  const value = (minorUnits / 100).toLocaleString('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${SYMBOL[currency]} ${value}`;
}

/**
 * Spells an amount out, for the receipt-style line under the digits and for the audio
 * summary.
 *
 * NOT IMPLEMENTED on purpose. Spanish number words have enough edge cases that a quick
 * version is worse than none, because a wrong amount in words is the exact error this
 * exists to prevent. Cover at least these, with tests:
 *   - apocope before a noun: "un sol", "veintiún mil soles", "ciento un mil soles"
 *   - "cien" for exactly 100 and "ciento ..." above it
 *   - "mil" (never "un mil"), "un millón", "dos millones de soles"
 *   - 16 to 29 written as one word: "dieciséis", "veintidós"
 *   - the cents suffix, for example "con 50/100". Confirm the phrasing against real
 *     Peruvian receipts (see .kiro/steering/i18n-voice.md).
 */
export function moneyInWords(_value: Money): string {
  throw new Error('Not implemented: .kiro/specs/record-creation/tasks.md, task 3');
}
