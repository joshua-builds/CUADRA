/**
 * Money formatting.
 *
 * Owner: [J]. Amounts are integers of minor units. The spelled-out form is not
 * decoration: it is what stops a dispute over a misread digit, and it is what
 * the audio summary reads out.
 */
import type { Money } from './types';

const SYMBOL: Record<Money['currency'], string> = { PEN: 'S/', USD: 'US$' };
const MAJOR_NAME: Record<Money['currency'], [string, string]> = {
  PEN: ['sol', 'soles'],
  USD: ['dólar', 'dólares'],
};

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

const UNITS = [
  '',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
  'veinte',
] as const;

const TENS = [
  '',
  '',
  'veinti',
  'treinta',
  'cuarenta',
  'cincuenta',
  'sesenta',
  'setenta',
  'ochenta',
  'noventa',
] as const;

const HUNDREDS = [
  '',
  'ciento',
  'doscientos',
  'trescientos',
  'cuatrocientos',
  'quinientos',
  'seiscientos',
  'setecientos',
  'ochocientos',
  'novecientos',
] as const;

function underThousand(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'cien';

  const h = Math.floor(n / 100);
  const rest = n % 100;
  const head = HUNDREDS[h] ?? '';

  let tail = '';
  if (rest <= 20) {
    tail = UNITS[rest] ?? '';
  } else {
    const t = Math.floor(rest / 10);
    const u = rest % 10;
    const tensWord = TENS[t] ?? '';
    if (t === 2) {
      tail = u === 0 ? 'veinte' : `${tensWord}${UNITS[u]}`;
    } else {
      tail = u === 0 ? tensWord : `${tensWord} y ${UNITS[u]}`;
    }
  }

  return [head, tail].filter(Boolean).join(' ');
}

function integerToWords(n: number): string {
  if (n === 0) return 'cero';

  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];

  if (millions === 1) parts.push('un millón');
  else if (millions > 1) parts.push(`${underThousand(millions)} millones`);

  if (thousands === 1) parts.push('mil');
  else if (thousands > 1) parts.push(`${underThousand(thousands)} mil`);

  if (rest > 0) parts.push(underThousand(rest));

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Spells out an amount the way a Peruvian receipt does, for example
 * "mil doscientos cincuenta soles con 50/100".
 *
 * Supports up to 999 999 999 major units, which is far beyond any realistic
 * agreement in this product.
 */
export function moneyInWords({ minorUnits, currency }: Money): string {
  const negative = minorUnits < 0;
  const abs = Math.abs(minorUnits);
  const major = Math.floor(abs / 100);
  const minor = abs % 100;

  const [one, many] = MAJOR_NAME[currency];
  const noun = major === 1 ? one : many;
  const words = `${integerToWords(major)} ${noun} con ${String(minor).padStart(2, '0')}/100`;

  return negative ? `menos ${words}` : words;
}