/**
 * Tests for the category classifier.
 *
 * Owner: [R].
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG, CATEGORY_IDS, FALLBACK_CATEGORY_ID } from '@/features/catalog';
import {
  DEFAULT_SIGNALS,
  FORBIDDEN_SIGNALS,
  LOW_CONFIDENCE,
  UNSUPPORTED_SIGNALS,
  classify,
  confidenceFor,
  normalize,
  tokenize,
  type SignalConfig,
} from '@/features/classifier';

const VALID_CATEGORIES: string[] = [...CATEGORY_IDS, 'no_soportado', 'prohibido'];

/** Test data only. The product has no list of forbidden content yet. */
const WITH_TEST_FORBIDDEN: SignalConfig = {
  ...DEFAULT_SIGNALS,
  forbidden: ['sustancia de prueba', 'palabra vedada de prueba'],
};

describe('normalize', () => {
  it('lowercases, removes accents and punctuation, and keeps single spaces', () => {
    expect(normalize('  ¡Pintar,   LÁTEX!  ')).toBe('pintar latex');
    expect(normalize('Albañil')).toBe('albanil');
    expect(normalize('desagüe')).toBe('desague');
    expect(normalize('ÁÉÍÓÚ Ü Ñ')).toBe('aeiou u n');
  });

  it('turns hyphens, slashes and line breaks into single spaces', () => {
    expect(normalize('pintar-latex/esmalte\n\ttemple')).toBe('pintar latex esmalte temple');
  });

  it('keeps digits and returns an empty string for nothing but punctuation', () => {
    expect(normalize('5000 soles')).toBe('5000 soles');
    expect(normalize('...!!!   ¿?')).toBe('');
    expect(normalize('')).toBe('');
  });

  it('is the same for text typed with composed or decomposed accents', () => {
    expect(normalize('látex')).toBe(normalize('la\u0301tex'));
  });

  it('splits into words', () => {
    expect(tokenize('Maestro de obra!')).toEqual(['maestro', 'de', 'obra']);
    expect(tokenize('   ')).toEqual([]);
  });
});

describe('classify: a typical sentence for each category', () => {
  it('recognises pintura', () => {
    expect(classify('Necesito pintar la fachada de mi casa con látex')).toEqual({
      category: 'pintura',
      confidence: 0.75,
      matchedSignals: ['pintar', 'látex'],
    });
  });

  it('recognises gasfiteria', () => {
    expect(classify('El gasfitero va a cambiar el caño y la terma')).toEqual({
      category: 'gasfiteria',
      confidence: 0.875,
      matchedSignals: ['gasfitero', 'caño', 'terma'],
    });
  });

  it('recognises albanileria', () => {
    expect(classify('Maestro de obra para el tarrajeo y levantar un muro de ladrillo')).toEqual({
      category: 'albanileria',
      confidence: 0.875,
      matchedSignals: ['maestro de obra', 'ladrillo', 'tarrajeo'],
    });
  });

  it('falls back to generico, at low confidence, when there is no signal', () => {
    expect(classify('Voy a vender mi moto usada')).toEqual({
      category: FALLBACK_CATEGORY_ID,
      confidence: LOW_CONFIDENCE,
      matchedSignals: [],
    });
  });

  it('takes the ids of the four categories from the catalog', () => {
    const ids = new Set(
      [
        classify('pintar látex'),
        classify('gasfitero y terma'),
        classify('albañil y cemento'),
        classify('nada claro'),
      ].map((c) => c.category),
    );
    expect(ids).toEqual(new Set(CATEGORY_IDS));
  });
});

describe('classify: confidence', () => {
  it('follows strength times purity: 1 - 0.5^k, times k / (k + r)', () => {
    expect(confidenceFor(1, 0)).toBe(0.5);
    expect(confidenceFor(2, 0)).toBe(0.75);
    expect(confidenceFor(3, 0)).toBe(0.875);
    expect(confidenceFor(4, 0)).toBe(0.9375);
    expect(confidenceFor(2, 1)).toBe(0.5);
    expect(confidenceFor(3, 3)).toBe(0.4375);
    expect(confidenceFor(0, 0)).toBe(0);
  });

  it('drops when another category also had a signal, but the winner still wins', () => {
    expect(classify('pintar látex y terma')).toEqual({
      category: 'pintura',
      confidence: 0.5,
      matchedSignals: ['pintar', 'látex'],
    });
  });

  it('counts a signal once however often it appears', () => {
    expect(classify('pintar pintar pintar pintar')).toEqual({
      category: 'pintura',
      confidence: 0.5,
      matchedSignals: ['pintar'],
    });
  });

  it('stays between 0 and 1 for every signal alone and in pairs', () => {
    const everySignal = [
      ...Object.values(DEFAULT_SIGNALS.categories).flat(),
      ...DEFAULT_SIGNALS.unsupported,
    ];
    const texts = [
      ...everySignal,
      ...everySignal.flatMap((a) => everySignal.map((b) => `${a} ${b}`)),
      '',
      '   ',
      'texto sin señales',
    ];
    for (const text of texts) {
      const result = classify(text);
      expect(result.confidence, text).toBeGreaterThanOrEqual(0);
      expect(result.confidence, text).toBeLessThanOrEqual(1);
      expect(VALID_CATEGORIES, text).toContain(result.category);
    }
  });

  it('stays between 0 and 1 for the forbidden category too', () => {
    const result = classify('sustancia de prueba y palabra vedada de prueba', WITH_TEST_FORBIDDEN);
    expect(result.category).toBe('prohibido');
    expect(result.confidence).toBe(0.75);
  });
});

describe('classify: capitals, accents and punctuation', () => {
  it('gives the same answer however the text is written', () => {
    const expected = classify('pintar latex');
    for (const text of [
      'PINTAR LÁTEX',
      'Pintar látex.',
      '¡Pintar, látex!',
      '  pintar\n\tlatex  ',
      'pintar-látex',
      'PiNtAr LaTeX???',
    ]) {
      expect(classify(text), text).toEqual(expected);
    }
  });

  it('matches catalog signals that have accents against text without them, and the other way round', () => {
    expect(classify('desague tapado').category).toBe('gasfiteria');
    expect(classify('desagüe tapado').category).toBe('gasfiteria');
    expect(classify('albanil para mi casa').category).toBe('albanileria');
    expect(classify('ALBAÑILERÍA').category).toBe('albanileria');
  });

  it('reports the signal as it is written in the data, not as normalised', () => {
    expect(classify('LATEX').matchedSignals).toEqual(['látex']);
  });
});

describe('classify: whole words only', () => {
  it('does not match a signal inside a longer word', () => {
    // "pintarrajear" starts with "pintar", "termales" contains "terma", "templete"
    // starts with "temple", "cementerio" and "cementar" are not "cemento".
    for (const text of [
      'quiero pintarrajear la pared',
      'vamos a las aguas termales',
      'armar un templete',
      'visitar el cementerio',
    ]) {
      expect(classify(text), text).toEqual({
        category: FALLBACK_CATEGORY_ID,
        confidence: LOW_CONFIDENCE,
        matchedSignals: [],
      });
    }
  });

  it('does not match a word that merely starts or ends like a signal', () => {
    expect(classify('antipintura').category).toBe(FALLBACK_CATEGORY_ID);
    expect(classify('superterma').category).toBe(FALLBACK_CATEGORY_ID);
  });

  it('has no stemming: a plural or a conjugation is a different word', () => {
    expect(classify('las pinturas').category).toBe(FALLBACK_CATEGORY_ID);
    expect(classify('estoy pintando').category).toBe(FALLBACK_CATEGORY_ID);
  });

  it('matches a phrase only when all its words are there, together and in order', () => {
    expect(classify('un maestro de obra').category).toBe('albanileria');
    expect(classify('maestro').category).toBe(FALLBACK_CATEGORY_ID);
    expect(classify('obra de maestro').category).toBe(FALLBACK_CATEGORY_ID);
    expect(classify('maestro y de obra').category).toBe(FALLBACK_CATEGORY_ID);
    expect(classify('se rompió la llave de paso').category).toBe('gasfiteria');
    expect(classify('la llave y el paso').category).toBe(FALLBACK_CATEGORY_ID);
  });
});

describe('classify: empty text', () => {
  it('gives generico with confidence 0 for an empty text or one with only spaces', () => {
    for (const text of ['', ' ', '   ', '\n\t  \n']) {
      expect(classify(text), JSON.stringify(text)).toEqual({
        category: 'generico',
        confidence: 0,
        matchedSignals: [],
      });
    }
  });

  it('does the same for text with nothing but punctuation', () => {
    expect(classify('...!!! ¿?')).toEqual({ category: 'generico', confidence: 0, matchedSignals: [] });
  });

  it('keeps empty text apart from text with no signal, which has low confidence', () => {
    expect(classify('').confidence).toBeLessThan(classify('hola').confidence);
  });
});

describe('classify: a tie between two categories', () => {
  it('gives generico at low confidence, and lists the signals that tied', () => {
    expect(classify('pintar y terma')).toEqual({
      category: 'generico',
      confidence: LOW_CONFIDENCE,
      matchedSignals: ['pintar', 'terma'],
    });
  });

  it('applies to ties with more signals too', () => {
    const result = classify('pintar látex, terma y caño');
    expect(result.category).toBe('generico');
    expect(result.confidence).toBe(LOW_CONFIDENCE);
    expect(result.matchedSignals).toEqual(['pintar', 'látex', 'caño', 'terma']);
  });

  it('is broken by one more signal on one side', () => {
    expect(classify('pintar látex esmalte y terma').category).toBe('pintura');
  });

  it('does not depend on the order of the words in the text', () => {
    expect(classify('terma y pintar')).toEqual(classify('pintar y terma'));
  });
});

describe('classify: no_soportado', () => {
  it('beats the categories, however many of their signals the text has', () => {
    const result = classify('Quiero pintar la casa con látex y esmalte, y contratar un electricista');
    expect(result).toEqual({
      category: 'no_soportado',
      confidence: 0.5,
      matchedSignals: ['electricista'],
    });
  });

  it('is triggered by every unsupported signal on its own', () => {
    for (const signal of DEFAULT_SIGNALS.unsupported) {
      expect(classify(signal).category, signal).toBe('no_soportado');
    }
  });

  it('covers electricity, moving, events and agriculture', () => {
    expect(Object.keys(UNSUPPORTED_SIGNALS).sort()).toEqual(['agro', 'electricidad', 'evento', 'mudanza']);
    expect(classify('necesito un electricista').matchedSignals).toEqual(['electricista']);
    expect(classify('una mudanza para el sábado').matchedSignals).toEqual(['mudanza']);
    expect(classify('servicio de catering para un matrimonio').matchedSignals).toEqual([
      'matrimonio',
      'catering',
    ]);
    expect(classify('acuerdo de compra adelantada de la cosecha').matchedSignals).toEqual([
      'cosecha',
      'compra adelantada',
    ]);
  });

  it('matches without accents or capitals', () => {
    expect(classify('INSTALACION ELECTRICA').category).toBe('no_soportado');
    expect(classify('trabajo eléctrico').category).toBe('no_soportado');
    expect(classify('trabajo ELECTRICO').category).toBe('no_soportado');
  });

  it('respects whole words', () => {
    expect(classify('eventualmente pintar látex').category).toBe('pintura');
  });
});

describe('classify: prohibido', () => {
  it('is empty on purpose: no document lists what must be refused', () => {
    expect(FORBIDDEN_SIGNALS).toEqual([]);
    expect(DEFAULT_SIGNALS.forbidden).toEqual([]);
  });

  it('therefore never answers prohibido with the default lists', () => {
    const everySignal = [
      ...Object.values(DEFAULT_SIGNALS.categories).flat(),
      ...DEFAULT_SIGNALS.unsupported,
    ];
    for (const signal of everySignal) expect(classify(signal).category).not.toBe('prohibido');
  });

  it('wins over everything when a list is given', () => {
    const text = 'pintar látex esmalte, un electricista y sustancia de prueba';
    expect(classify(text, WITH_TEST_FORBIDDEN)).toEqual({
      category: 'prohibido',
      confidence: 0.5,
      matchedSignals: ['sustancia de prueba'],
    });
  });

  it('wins over no_soportado and over a text that would be a clear category', () => {
    expect(classify('electricista y palabra vedada de prueba', WITH_TEST_FORBIDDEN).category).toBe('prohibido');
    expect(classify('gasfitero terma caño palabra vedada de prueba', WITH_TEST_FORBIDDEN).category).toBe('prohibido');
  });

  it('is decided before the empty-text check only when there is text to read', () => {
    expect(classify('   ', WITH_TEST_FORBIDDEN).category).toBe('generico');
  });

  it('respects whole words and normalising', () => {
    expect(classify('SUSTANCIA, DE prueba!', WITH_TEST_FORBIDDEN).category).toBe('prohibido');
    expect(classify('sustancias de prueba', WITH_TEST_FORBIDDEN).category).toBe('generico');
  });
});

describe('classify: determinism and purity', () => {
  it('gives the same output for the same input, every time', () => {
    const text = 'Necesito pintar la fachada con látex y esmalte, y también un gasfitero';
    const first = classify(text);
    for (let i = 0; i < 50; i += 1) expect(classify(text)).toEqual(first);
  });

  it('does not change the lists it is given, nor the catalog', () => {
    const before = JSON.stringify([DEFAULT_SIGNALS, CATALOG]);
    classify('pintar látex electricista');
    classify('pintar y terma', WITH_TEST_FORBIDDEN);
    expect(JSON.stringify([DEFAULT_SIGNALS, CATALOG])).toBe(before);
  });

  it('returns only the three fields it promises', () => {
    expect(Object.keys(classify('pintar látex')).sort()).toEqual(['category', 'confidence', 'matchedSignals']);
  });
});

describe('classify: it does not read amounts', () => {
  it('gives the same answer whatever amount the text mentions', () => {
    const base = classify('pintar la fachada por soles');
    for (const text of [
      'pintar la fachada por 500 soles',
      'pintar la fachada por S/ 5,000.00 soles',
      'pintar la fachada por mil doscientos soles',
      'pintar la fachada por $9999',
    ]) {
      expect(classify(text), text).toEqual(base);
    }
  });

  it('has no amount in what it returns', () => {
    const result = classify('pintar látex por 5000 soles');
    // The confidence is a number, but the category and the signals carry no amount.
    expect(JSON.stringify([result.category, result.matchedSignals])).not.toMatch(/\d|soles/);
  });
});

describe('the lists of signals', () => {
  const lists: [string, readonly string[]][] = [
    ...CATEGORY_IDS.map((id): [string, readonly string[]] => [id, DEFAULT_SIGNALS.categories[id]]),
    ['no_soportado', DEFAULT_SIGNALS.unsupported],
    ['prohibido', DEFAULT_SIGNALS.forbidden],
  ];

  it('never repeat a signal between two lists, once normalised', () => {
    const all = lists.flatMap(([, signals]) => signals.map((signal) => normalize(signal)));
    expect(new Set(all).size).toBe(all.length);
  });

  it('never repeat a signal inside a list, once normalised', () => {
    for (const [name, signals] of lists) {
      const normalized = signals.map((signal) => normalize(signal));
      expect(new Set(normalized).size, name).toBe(normalized.length);
    }
  });

  it('have no empty signal, and every one is lowercase and trimmed', () => {
    for (const [name, signals] of lists) {
      for (const signal of signals) {
        expect(normalize(signal), `${name}: ${signal}`).not.toBe('');
        expect(signal, name).toBe(signal.trim());
        expect(signal, name).toBe(signal.toLowerCase());
      }
    }
  });

  it('take the category signals from the catalog, not from a copy', () => {
    for (const id of CATEGORY_IDS) expect(DEFAULT_SIGNALS.categories[id]).toBe(CATALOG[id].signals);
  });

  it('contain no amounts', () => {
    for (const [name, signals] of lists) {
      for (const signal of signals) expect(signal, name).not.toMatch(/\d|S\/|\bsoles\b|\$/i);
    }
  });
});

describe('the files', () => {
  it('are marked [R] and, for what no spec defines, as proposals pending Joshua', () => {
    for (const file of ['index', 'types', 'normalize', 'signals', 'classify']) {
      const source = readFileSync(new URL(`../../src/features/classifier/${file}.ts`, import.meta.url), 'utf8');
      expect(source, file).toMatch(/Owner: \[R\]/);
    }
    for (const file of ['index', 'types', 'signals', 'classify']) {
      const source = readFileSync(new URL(`../../src/features/classifier/${file}.ts`, import.meta.url), 'utf8');
      expect(source, file).toMatch(/propuesta pendiente de aprobación de Joshua/i);
    }
  });

  it('use no regex lookbehind, which Safari before 16.4 cannot parse', () => {
    for (const file of ['index', 'types', 'normalize', 'signals', 'classify']) {
      const source = readFileSync(new URL(`../../src/features/classifier/${file}.ts`, import.meta.url), 'utf8');
      expect(source, file).not.toMatch(/\(\?<[=!]/);
    }
  });
});
