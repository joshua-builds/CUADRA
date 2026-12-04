import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isAnchored, keepAnchored } from '@/features/conversation/anchoring';
import {
  isRepeatRequest,
  normalize,
  parseAmount,
  readCorrection,
  readYesNo,
} from '@/features/conversation/parse';
import type { Note } from '@/features/conversation/types';

describe('parseAmount reads only what was said', () => {
  it.each([
    ['800', 80_000],
    ['800 soles', 80_000],
    ['S/ 800', 80_000],
    ['s/800', 80_000],
    ['1250', 125_000],
    ['1,250', 125_000],
    ['1.250', 125_000],
    ['1,250.50', 125_050],
    ['1.250,50', 125_050],
    ['800.5', 80_050],
    ['2 mil', 200_000],
    ['2mil soles', 200_000],
    ['2 500', 250_000],
    ['son 950 por todo', 95_000],
  ])('"%s" is %i céntimos', (text, minor) => {
    expect(parseAmount(text)?.minorUnits).toBe(minor);
  });

  it.each([
    ['no number at all', 'pintar la sala'],
    ['numbers in words, which are not read', 'ochocientos soles'],
    ['two numbers, which is ambiguous', 'entre 800 y 900'],
    ['a number of rooms and a price in one sentence', 'pinto 3 cuartos por 800'],
    ['zero', '0 soles'],
    ['mixed separators that do not make sense', '1.250.5,0'],
  ])('returns null for %s', (_label, text) => {
    expect(parseAmount(text)).toBeNull();
  });

  it('marks approximate amounts', () => {
    expect(parseAmount('como 800')?.approximate).toBe(true);
    expect(parseAmount('más o menos 800')?.approximate).toBe(true);
    expect(parseAmount('800')?.approximate).toBe(false);
  });

  it('marks slang amounts for confirmation instead of trusting them', () => {
    expect(parseAmount('800 lucas')?.needsConfirmation).toBe(true);
    expect(parseAmount('una luca 500')?.needsConfirmation).toBe(true);
    expect(parseAmount('800 soles')?.needsConfirmation).toBe(false);
  });

  it('reads dollars when said', () => {
    expect(parseAmount('300 dólares')?.currency).toBe('USD');
    expect(parseAmount('300 soles')?.currency).toBe('PEN');
  });

  it('reads back any whole amount written with digits, exactly', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 9_999_999 }), (n) => {
        expect(parseAmount(`${n} soles`)?.minorUnits).toBe(n * 100);
      }),
    );
  });

  it('never invents an amount from a sentence without digits', () => {
    fc.assert(
      fc.property(fc.string().filter((s) => !/\d/.test(s)), (s) => {
        expect(parseAmount(s)).toBeNull();
      }),
    );
  });
});

describe('readCorrection', () => {
  it.each([
    ['no, eran 800', '800'],
    ['No eran 800 soles', '800 soles'],
    ['no, 750', '750'],
    ['perdón, son 900', '900'],
    ['me equivoqué, eran 600', '600'],
    ['mejor 650', '650'],
    ['no, era el jueves', 'el jueves'],
  ])('"%s" corrects to "%s"', (text, rest) => {
    expect(readCorrection(text)).toBe(rest);
  });

  it.each([
    'no',
    'no sé',
    'pintar la sala',
    'sí, está bien',
    'nos vemos el lunes',
    'no incluye muebles',
    'No se incluyen los materiales',
  ])(
    '"%s" is not a correction',
    (text) => {
      expect(readCorrection(text)).toBeNull();
    },
  );
});

describe('readYesNo and repeat requests', () => {
  it.each(['sí', 'Si', 'sí, está bien', 'correcto', 'dale', 'así es', 'ok'])('"%s" is yes', (t) => {
    expect(readYesNo(t)).toBe('yes');
  });

  it.each(['no', 'No, corregir', 'está mal'])('"%s" is no', (t) => {
    expect(readYesNo(t)).toBe('no');
  });

  it('is neither for an unrelated answer', () => {
    expect(readYesNo('el cliente compra la pintura')).toBeNull();
  });

  it.each(['repite', '¿Qué anotaste?', 'otra vez por favor'])('"%s" asks to repeat', (t) => {
    expect(isRepeatRequest(t)).toBe(true);
  });

  it('normalizes accents, case and punctuation', () => {
    expect(normalize('¿Qué ANOTASTE, Cuadrito?')).toBe('que anotaste cuadrito');
  });
});

const money = (minorUnits: number, quote: string): Note => ({
  field: 'amount',
  labelKey: 'cuadrito.field.amount',
  value: { kind: 'money', minorUnits, currency: 'PEN' },
  quote,
});

describe('Cuadrito only writes down what the person said', () => {
  it('keeps an amount that is in the person words', () => {
    expect(isAnchored(money(80_000, '800 soles'), 'Pintar la sala por 800 soles')).toBe(true);
  });

  it('drops an amount whose quote is not in the person words', () => {
    expect(isAnchored(money(80_000, '800 soles'), 'Pintar la sala')).toBe(false);
  });

  it('drops an amount that does not match its own quote (a rounded or invented price)', () => {
    expect(isAnchored(money(85_000, '800 soles'), 'por 800 soles')).toBe(false);
    expect(isAnchored(money(80_000, 'barato'), 'es barato')).toBe(false);
  });

  it('drops an amount copied from somewhere other than the person', () => {
    // The question mentioned a price; the person did not.
    expect(isAnchored(money(50_000, '500'), 'sí, el cliente compra')).toBe(false);
  });

  it('keeps text only when the value is inside the quote', () => {
    const note: Note = { field: 'what', labelKey: 'cuadrito.field.what', value: { kind: 'text', text: 'pintar la sala' }, quote: 'pintar la sala' };
    expect(isAnchored(note, 'Quiero pintar la sala')).toBe(true);
    expect(isAnchored({ ...note, value: { kind: 'text', text: 'pintar toda la casa' } }, 'Quiero pintar la sala')).toBe(false);
  });

  it('keeps a quantity only when its number and unit are in the quote', () => {
    const note: Note = { field: 'paint', labelKey: 'cuadrito.field.what', value: { kind: 'quantity', amount: 20, unit: 'galones' }, quote: '20 galones' };
    expect(isAnchored(note, 'son 20 galones de pintura')).toBe(true);
    expect(isAnchored({ ...note, value: { kind: 'quantity', amount: 25, unit: 'galones' } }, 'son 20 galones de pintura')).toBe(false);
  });

  it('never keeps an amount that the person did not say, whatever the engine claims', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        (said, claimed) => {
          fc.pre(said !== claimed);
          const utterance = `el trabajo sale ${said} soles`;
          const { kept } = keepAnchored(
            [money(claimed * 100, `${claimed} soles`), money(claimed * 100, `${said} soles`)],
            utterance,
          );
          expect(kept).toEqual([]);
        },
      ),
    );
  });
});
