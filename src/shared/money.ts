/**
 * Money helpers.
 *
 * Owner: [R]. Amounts are integers of minor units (céntimos), never floats.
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

// ---------------------------------------------------------------- amount in words

const UNITS = [
  'cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve',
  'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete',
  'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés',
  'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve',
] as const;
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'] as const;
const HUNDREDS = [
  '', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos',
  'seiscientos', 'setecientos', 'ochocientos', 'novecientos',
] as const;

/** Largest whole amount spelled out: 999 999 999. Far above anything in this product. */
export const MAX_WORDS_MAJOR = 999_999_999;

/**
 * 0 to 999. `apocope` turns a final "uno" into "un" and "veintiuno" into "veintiún",
 * which Spanish requires right before "mil" or "millón".
 */
function under1000(n: number, apocope: boolean): string {
  if (n === 100) return 'cien';
  const h = Math.floor(n / 100);
  const rest = n % 100;
  let tail = '';
  if (rest > 0 && rest < 30) tail = UNITS[rest] as string;
  else if (rest >= 30) {
    const t = TENS[Math.floor(rest / 10)] as string;
    const u = rest % 10;
    tail = u === 0 ? t : `${t} y ${UNITS[u] as string}`;
  }
  if (apocope) {
    if (tail === 'uno' || tail.endsWith(' uno')) tail = `${tail.slice(0, -3)}un`;
    else if (tail === 'veintiuno') tail = 'veintiún';
  }
  return [HUNDREDS[h] as string, tail].filter(Boolean).join(' ');
}

/** A whole number from 0 to MAX_WORDS_MAJOR in Spanish words. */
export function integerInWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0 || n > MAX_WORDS_MAJOR) {
    throw new RangeError(`Cannot spell out ${n}`);
  }
  if (n === 0) return 'cero';
  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (millions === 1) parts.push('un millón');
  else if (millions > 1) parts.push(`${under1000(millions, true)} millones`);
  // "mil", never "un mil".
  if (thousands === 1) parts.push('mil');
  else if (thousands > 1) parts.push(`${under1000(thousands, true)} mil`);
  if (rest > 0) parts.push(under1000(rest, false));
  return parts.join(' ');
}

const CURRENCY_WORDS: Record<Money['currency'], string> = { PEN: 'soles', USD: 'dólares americanos' };

/**
 * Spells an amount out in receipt style, for the line under the digits and for the audio
 * summary, wherever the person commits (ux-accessibility.md, i18n-voice.md):
 *
 *   S/ 1,250.00  -> "mil doscientos cincuenta con 00/100 soles"
 *   S/ 121.50    -> "ciento veintiuno con 50/100 soles"
 *   S/ 21,000.00 -> "veintiún mil con 00/100 soles"
 *   S/ 2,000,000 -> "dos millones con 00/100 soles"
 *
 * The receipt form puts "con NN/100" between the number and the currency, so the last
 * word stays "uno" and the currency is always plural. The apocope ("un", "veintiún")
 * applies before "mil" and "millón". Spanish is the language of the receipt, so this is
 * Spanish in both locales. To confirm against real Peruvian receipts before shipping.
 *
 * Throws on a negative, fractional or too large amount: a wrong amount in words is the
 * exact error this exists to prevent, so it never guesses.
 */
export function moneyInWords({ minorUnits, currency }: Money): string {
  if (!Number.isSafeInteger(minorUnits) || minorUnits < 0) {
    throw new RangeError('Amount must be a whole, non-negative number of minor units.');
  }
  const major = Math.floor(minorUnits / 100);
  const cents = String(minorUnits % 100).padStart(2, '0');
  return `${integerInWords(major)} con ${cents}/100 ${CURRENCY_WORDS[currency]}`;
}
