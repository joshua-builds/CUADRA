import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { integerInWords, MAX_WORDS_MAJOR, moneyInWords } from '@/shared/money';

const pen = (major: number, cents = 0) => moneyInWords({ minorUnits: major * 100 + cents, currency: 'PEN' });

describe('integerInWords', () => {
  it.each([
    [0, 'cero'],
    [1, 'uno'],
    [10, 'diez'],
    [15, 'quince'],
    [16, 'dieciséis'],
    [21, 'veintiuno'],
    [22, 'veintidós'],
    [23, 'veintitrés'],
    [26, 'veintiséis'],
    [29, 'veintinueve'],
    [30, 'treinta'],
    [31, 'treinta y uno'],
    [99, 'noventa y nueve'],
    [100, 'cien'],
    [101, 'ciento uno'],
    [121, 'ciento veintiuno'],
    [200, 'doscientos'],
    [500, 'quinientos'],
    [700, 'setecientos'],
    [900, 'novecientos'],
    [999, 'novecientos noventa y nueve'],
    [1000, 'mil'],
    [1001, 'mil uno'],
    [1250, 'mil doscientos cincuenta'],
    [2000, 'dos mil'],
    [21_000, 'veintiún mil'],
    [31_000, 'treinta y un mil'],
    [100_000, 'cien mil'],
    [101_000, 'ciento un mil'],
    [121_000, 'ciento veintiún mil'],
    [1_000_000, 'un millón'],
    [1_000_001, 'un millón uno'],
    [2_000_000, 'dos millones'],
    [21_000_000, 'veintiún millones'],
    [MAX_WORDS_MAJOR, 'novecientos noventa y nueve millones novecientos noventa y nueve mil novecientos noventa y nueve'],
  ])('%i is "%s"', (n, words) => {
    expect(integerInWords(n)).toBe(words);
  });

  it('never says "un mil" for one thousand ("treinta y un mil" is correct and allowed)', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: MAX_WORDS_MAJOR }), (n) => {
      expect(integerInWords(n)).not.toMatch(/(^|millón |millones )un mil( |$)/);
    }));
  });

  it('never leaves a double space or a stray "y"', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: MAX_WORDS_MAJOR }), (n) => {
      const w = integerInWords(n);
      expect(w).not.toMatch(/ {2}|^ | $|^y | y$/);
    }));
  });

  it.each([-1, 1.5, MAX_WORDS_MAJOR + 1, Number.NaN])('refuses %s', (n) => {
    expect(() => integerInWords(n)).toThrow(RangeError);
  });
});

describe('moneyInWords, receipt style', () => {
  it.each([
    [1250, 0, 'mil doscientos cincuenta con 00/100 soles'],
    [800, 0, 'ochocientos con 00/100 soles'],
    [121, 50, 'ciento veintiuno con 50/100 soles'],
    [1, 0, 'uno con 00/100 soles'],
    [0, 5, 'cero con 05/100 soles'],
    [21_000, 0, 'veintiún mil con 00/100 soles'],
    [2_000_000, 0, 'dos millones con 00/100 soles'],
  ])('S/ %i.%i', (major, cents, words) => {
    expect(pen(major, cents)).toBe(words);
  });

  it('says dollars when the amount is in dollars', () => {
    expect(moneyInWords({ minorUnits: 30_000, currency: 'USD' })).toBe('trescientos con 00/100 dólares americanos');
  });

  it('the cents in words always match the cents of the amount', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: MAX_WORDS_MAJOR * 100 + 99 }), (minor) => {
      const words = moneyInWords({ minorUnits: minor, currency: 'PEN' });
      expect(words.endsWith(` con ${String(minor % 100).padStart(2, '0')}/100 soles`)).toBe(true);
    }));
  });

  it.each([-1, 10.5])('refuses %s minor units', (minorUnits) => {
    expect(() => moneyInWords({ minorUnits, currency: 'PEN' })).toThrow(RangeError);
  });
});
