/**
 * Tests for the question engine.
 *
 * Owner: [R].
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG, CATEGORY_IDS, type CatalogField, type Category } from '@/features/catalog';
import {
  MAX_QUESTIONS,
  QUESTION_PRIORITY,
  hasValue,
  nextQuestions,
  stateOf,
  type Answer,
  type Answers,
  type Question,
} from '@/features/questions';

const categories: Category[] = CATEGORY_IDS.map((id) => CATALOG[id]);
const required = (category: Category): CatalogField[] => category.fields.filter((f) => f.required);

/** A valid answer from the user for a field, whatever its type. */
function userAnswer(field: CatalogField): Answer {
  switch (field.type) {
    case 'text':
      return { value: 'algo de prueba', source: 'user' };
    case 'date':
      return { value: '2026-01-31', source: 'user' };
    case 'list':
      return { value: ['uno'], source: 'user' };
    case 'money':
      return { value: { minorUnits: 100_000, currency: 'PEN' }, source: 'user' };
    case 'number':
      return { value: 2, source: 'user' };
    case 'yes_no':
      return { value: true, source: 'user' };
    case 'choice':
      return { value: field.choices[0].id, source: 'user' };
  }
}

function answersFor(fields: readonly CatalogField[]): Answers {
  return Object.fromEntries(fields.map((f) => [f.id, userAnswer(f)]));
}

/** The expected order of the required fields, computed on its own from the rules. */
function expectedOrder(category: Category): string[] {
  const req = required(category);
  const first = QUESTION_PRIORITY.flatMap((id) => req.filter((f) => f.id === id));
  const rest = req.filter((f) => !QUESTION_PRIORITY.includes(f.id));
  return [...first, ...rest].map((f) => f.id);
}

const ids = (questions: readonly Question[]) => questions.map((q) => q.fieldId);

describe('the limit of questions', () => {
  it('is three', () => {
    expect(MAX_QUESTIONS).toBe(3);
  });

  it('never asks more than three, in any category, whatever is already answered', () => {
    for (const category of categories) {
      const req = required(category);
      for (let mask = 0; mask < 2 ** req.length; mask += 1) {
        const answered = req.filter((_, i) => (mask >> i) & 1);
        const result = nextQuestions(category.id, answersFor(answered));
        expect(result.questions.length, `${category.id} #${mask}`).toBeLessThanOrEqual(3);
      }
    }
  });

  it('asks exactly three when at least three required fields are missing', () => {
    for (const category of categories) {
      expect(nextQuestions(category.id, {}).questions, category.id).toHaveLength(3);
    }
  });
});

describe('only required fields that are missing', () => {
  it('asks about required fields only, never about optional ones', () => {
    for (const category of categories) {
      const requiredIds = required(category).map((f) => f.id);
      const optional = category.fields.filter((f) => !f.required).map((f) => f.id);
      const walked = walk(category);
      for (const id of walked) expect(requiredIds, `${category.id}.${id}`).toContain(id);
      for (const id of optional) expect(walked, `${category.id}.${id}`).not.toContain(id);
    }
  });

  it('does not ask what has already been answered', () => {
    const result = nextQuestions('pintura', { alcance: userAnswer(CATALOG.pintura.fields[0]!) });
    expect(ids(result.questions)).not.toContain('alcance');
    expect(ids(result.questions)).toEqual(['monto_total', 'plazo', 'incluye']);
  });

  it('still asks when the answer is empty', () => {
    const empties: Answers = {
      alcance: { value: '   ', source: 'user' },
      monto_total: { value: null, source: 'user' },
      plazo: { value: '', source: 'user' },
      incluye: { value: [], source: 'user' },
      excluye: { value: ['  '], source: 'user' },
    };
    const result = nextQuestions('pintura', empties);
    expect(ids(result.questions)).toEqual(['alcance', 'monto_total', 'plazo']);
    expect(result.missingRequired).toBe(required(CATALOG.pintura).length);
  });

  it('ignores answers for fields that do not exist, and undefined answers', () => {
    const base = nextQuestions('gasfiteria', {});
    const noisy = nextQuestions('gasfiteria', {
      inventado: { value: 'x', source: 'user' },
      alcance: undefined,
    });
    expect(noisy).toEqual(base);
  });

  it('counts a false yes/no answer and a zero number as answers, but not a wrong shape', () => {
    const yesNo: CatalogField = { id: 't', label: 't', type: 'yes_no', required: true, termsKey: null, isPrice: false, inferable: true };
    const number: CatalogField = { id: 'n', label: 'n', type: 'number', required: true, termsKey: null, isPrice: false, inferable: true };
    expect(hasValue(yesNo, false)).toBe(true);
    expect(hasValue(yesNo, 'sí')).toBe(false);
    expect(hasValue(number, 0)).toBe(true);
    expect(hasValue(number, Number.NaN)).toBe(false);
    expect(hasValue(number, '2')).toBe(false);
  });

  it('only counts a choice that is one of the options', () => {
    const field = CATALOG.pintura.fields.find((f) => f.id === 'materiales_pone')!;
    expect(hasValue(field, 'provider')).toBe(true);
    expect(hasValue(field, 'client')).toBe(true);
    expect(hasValue(field, 'nadie sabe')).toBe(false);
    expect(hasValue(field, '')).toBe(false);
  });
});

describe('the order of priority', () => {
  it('puts alcance first, then monto_total, then plazo', () => {
    expect(QUESTION_PRIORITY.slice(0, 3)).toEqual(['alcance', 'monto_total', 'plazo']);
    for (const category of categories) {
      expect(ids(nextQuestions(category.id, {}).questions), category.id).toEqual([
        'alcance',
        'monto_total',
        'plazo',
      ]);
    }
  });

  it('follows with the rest in the order of the catalog', () => {
    const afterPriority = (category: Category) =>
      category.fields.filter((f) => f.required && !QUESTION_PRIORITY.includes(f.id)).map((f) => f.id);
    for (const category of categories) {
      const answered = category.fields.filter((f) => QUESTION_PRIORITY.includes(f.id));
      const result = nextQuestions(category.id, answersFor(answered));
      expect(ids(result.questions), category.id).toEqual(afterPriority(category).slice(0, 3));
    }
  });

  it('asks the whole list of required fields in exactly the expected order', () => {
    for (const category of categories) {
      expect(walk(category), category.id).toEqual(expectedOrder(category));
    }
  });

  it('puts a missing priority field before the others, even when the others come first in the catalog', () => {
    // incluye comes before plazo in no category, but answer everything but plazo and
    // alcance and check they still lead.
    const rest = CATALOG.albanileria.fields.filter((f) => f.id !== 'alcance' && f.id !== 'plazo');
    const result = nextQuestions('albanileria', answersFor(rest));
    expect(ids(result.questions)).toEqual(['alcance', 'plazo']);
  });

  it('breaks ties by the order of the catalog, never by chance', () => {
    const first = nextQuestions('albanileria', {});
    for (let i = 0; i < 50; i += 1) expect(nextQuestions('albanileria', {})).toEqual(first);
  });

  it('does not depend on the order in which the answers were given', () => {
    const fields = required(CATALOG.gasfiteria).slice(3, 6);
    const forward = answersFor(fields);
    const backward = Object.fromEntries(Object.entries(forward).reverse());
    expect(nextQuestions('gasfiteria', backward)).toEqual(nextQuestions('gasfiteria', forward));
  });

  it('lists only fields that exist in the catalog of every category', () => {
    expect(new Set(QUESTION_PRIORITY).size).toBe(QUESTION_PRIORITY.length);
    for (const category of categories) {
      const catalogIds = category.fields.map((f) => f.id);
      for (const id of QUESTION_PRIORITY) expect(catalogIds, `${category.id}.${id}`).toContain(id);
    }
  });
});

describe('prices and amounts', () => {
  const inferredMoney: Answer = { value: { minorUnits: 100_000, currency: 'PEN' }, source: 'inferred' };

  it('ignores an inferred amount: the field is still missing and is still asked', () => {
    for (const category of categories) {
      const result = nextQuestions(category.id, { monto_total: inferredMoney });
      expect(ids(result.questions), category.id).toContain('monto_total');
      expect(result.ignoredInferred, category.id).toEqual(['monto_total']);
    }
  });

  it('ignores an amount that does not say where it came from', () => {
    const result = nextQuestions('pintura', {
      monto_total: { value: { minorUnits: 100_000, currency: 'PEN' } } as unknown as Answer,
    });
    expect(ids(result.questions)).toContain('monto_total');
    expect(result.ignoredInferred).toEqual(['monto_total']);
  });

  it('accepts an amount that comes from the user', () => {
    const result = nextQuestions('pintura', {
      monto_total: { value: { minorUnits: 100_000, currency: 'PEN' }, source: 'user' },
    });
    expect(ids(result.questions)).not.toContain('monto_total');
    expect(result.ignoredInferred).toEqual([]);
  });

  it('does not accept an amount that is not valid money, even from the user', () => {
    for (const value of [
      { minorUnits: 12.5, currency: 'PEN' },
      { minorUnits: -1, currency: 'PEN' },
      { minorUnits: 100, currency: 'EUR' },
      '5000',
      5000,
      {},
    ]) {
      const result = nextQuestions('pintura', { monto_total: { value, source: 'user' } });
      expect(ids(result.questions), JSON.stringify(value)).toContain('monto_total');
      expect(result.ignoredInferred, JSON.stringify(value)).toEqual([]);
    }
  });

  it('asks for a price in one way only: say the amount, with nothing proposed', () => {
    for (const category of categories) {
      const question = nextQuestions(category.id, {}).questions.find((q) => q.fieldId === 'monto_total')!;
      expect(question).toEqual({
        fieldId: 'monto_total',
        text: 'Monto total',
        type: 'money',
        isPrice: true,
        termsKey: 'amount',
        hasDestination: true,
      });
    }
  });

  it('never carries a value, default, suggestion, example or range in any question', () => {
    const allowed = ['fieldId', 'text', 'type', 'isPrice', 'termsKey', 'hasDestination', 'choices'];
    for (const category of categories) {
      for (const question of everyQuestion(category)) {
        for (const key of Object.keys(question)) expect(allowed, `${category.id}.${question.fieldId}.${key}`).toContain(key);
      }
    }
  });

  it('contains no digits, S/, soles or $ in any question', () => {
    for (const category of categories) {
      for (const question of everyQuestion(category)) {
        const texts = [question.text, ...(question.choices ?? []).map((c) => c.label)];
        for (const text of texts) {
          expect(text, `${category.id}.${question.fieldId}: ${text}`).not.toMatch(/\d|S\/|\bsoles\b|\bsol\b|\$/i);
        }
      }
    }
  });

  it('accepts an inferred answer for a field that may be inferred, and says so', () => {
    const alcance = CATALOG.pintura.fields.find((f) => f.id === 'alcance')!;
    expect(alcance.inferable).toBe(true);
    expect(stateOf(alcance, { value: 'pintar la casa', source: 'inferred' })).toBe('answered');
    const total = CATALOG.pintura.fields.find((f) => f.id === 'monto_total')!;
    expect(stateOf(total, { value: { minorUnits: 1, currency: 'PEN' }, source: 'inferred' })).toBe('ignored');
    expect(stateOf(total, { value: { minorUnits: 1, currency: 'PEN' }, source: 'user' })).toBe('answered');
    expect(stateOf(total, undefined)).toBe('missing');
  });
});

describe('categories that are not asked', () => {
  it('asks nothing for no_soportado, and says it', () => {
    expect(nextQuestions('no_soportado', {})).toEqual({
      status: 'no_soportado',
      questions: [],
      missingRequired: 0,
      ignoredInferred: [],
    });
  });

  it('asks nothing for prohibido, and says it', () => {
    expect(nextQuestions('prohibido', {})).toEqual({
      status: 'prohibido',
      questions: [],
      missingRequired: 0,
      ignoredInferred: [],
    });
  });

  it('asks nothing whatever the answers are', () => {
    const answers = answersFor(CATALOG.pintura.fields);
    expect(nextQuestions('no_soportado', answers).questions).toEqual([]);
    expect(nextQuestions('prohibido', answers).questions).toEqual([]);
  });

  it('rejects a category that does not exist', () => {
    expect(() => nextQuestions('electricidad' as never, {})).toThrow(RangeError);
    expect(() => nextQuestions('constructor' as never, {})).toThrow(RangeError);
  });
});

describe('completo', () => {
  it('is the status when no required field is missing, with no questions', () => {
    for (const category of categories) {
      const result = nextQuestions(category.id, answersFor(required(category)));
      expect(result, category.id).toEqual({
        status: 'completo',
        questions: [],
        missingRequired: 0,
        ignoredInferred: [],
      });
    }
  });

  it('does not need the optional fields', () => {
    for (const category of categories) {
      const optional = category.fields.filter((f) => !f.required);
      expect(optional.length, category.id).toBeGreaterThan(0);
      expect(nextQuestions(category.id, answersFor(required(category))).status).toBe('completo');
    }
  });

  it('is pendiente while something required is missing, and counts what is missing', () => {
    for (const category of categories) {
      const req = required(category);
      const result = nextQuestions(category.id, answersFor(req.slice(1)));
      expect(result.status, category.id).toBe('pendiente');
      expect(result.missingRequired, category.id).toBe(1);
    }
  });

  it('counts everything missing, not only what is asked now', () => {
    for (const category of categories) {
      expect(nextQuestions(category.id, {}).missingRequired, category.id).toBe(required(category).length);
    }
  });
});

describe('required fields with nowhere to be stored yet', () => {
  const withoutDestination = (category: Category) =>
    required(category).filter((f) => f.termsKey === null).map((f) => f.id);

  it('are still asked, and marked as having no destination', () => {
    for (const category of categories) {
      for (const question of everyQuestion(category)) {
        const field = category.fields.find((f) => f.id === question.fieldId)!;
        expect(question.hasDestination, `${category.id}.${question.fieldId}`).toBe(field.termsKey !== null);
        expect(question.termsKey).toBe(field.termsKey);
      }
    }
  });

  it('are these in each category, which is what is left for Joshua to decide', () => {
    expect(withoutDestination(CATALOG.pintura)).toEqual(['materiales_pone', 'adicionales', 'superficies']);
    expect(withoutDestination(CATALOG.gasfiteria)).toEqual([
      'materiales_pone',
      'adicionales',
      'puntos',
      'rotura_repone',
    ]);
    expect(withoutDestination(CATALOG.albanileria)).toEqual(['materiales_pone', 'adicionales', 'medidas']);
    expect(withoutDestination(CATALOG.generico)).toEqual([]);
  });

  it('never invent a destination for them', () => {
    for (const category of categories) {
      for (const question of everyQuestion(category)) {
        if (!question.hasDestination) expect(question.termsKey).toBeNull();
      }
    }
  });
});

describe('questions carry what the catalog says', () => {
  it('take the text, type and options from the catalog', () => {
    for (const category of categories) {
      for (const question of everyQuestion(category)) {
        const field = category.fields.find((f) => f.id === question.fieldId)!;
        expect(question.text).toBe(field.label);
        expect(question.type).toBe(field.type);
        expect(question.isPrice).toBe(field.isPrice);
        if (field.type === 'choice') expect(question.choices).toEqual(field.choices);
        else expect(question).not.toHaveProperty('choices');
      }
    }
  });

  it('give options for choice questions, with the roles of types.ts', () => {
    const question = everyQuestion(CATALOG.pintura).find((q) => q.fieldId === 'materiales_pone')!;
    expect(question.type).toBe('choice');
    expect(question.choices?.map((c) => c.id)).toEqual(['provider', 'client', 'both']);
  });

  it('use no word the product bans', () => {
    const banned = /contrato|firma|firmad|validez|cl[aá]usula|estipulaci[oó]n|hash|blockchain|criptogr[aá]fic|procesar|gestionar|validar/i;
    for (const category of categories) {
      for (const question of everyQuestion(category)) {
        expect(question.text).not.toMatch(banned);
        for (const choice of question.choices ?? []) expect(choice.label).not.toMatch(banned);
      }
    }
  });
});

describe('purity', () => {
  it('gives the same result for the same input, every time', () => {
    const answers = answersFor(required(CATALOG.pintura).slice(0, 4));
    const first = nextQuestions('pintura', answers);
    for (let i = 0; i < 50; i += 1) expect(nextQuestions('pintura', answers)).toEqual(first);
  });

  it('does not change the answers it is given, nor the catalog', () => {
    const answers = answersFor(required(CATALOG.pintura).slice(0, 2));
    const before = JSON.stringify([answers, CATALOG]);
    nextQuestions('pintura', answers);
    nextQuestions('no_soportado', answers);
    expect(JSON.stringify([answers, CATALOG])).toBe(before);
  });
});

describe('the files', () => {
  const files = ['index', 'types', 'priority', 'answers', 'next'];

  it('are marked [R] and, for what no spec defines, as proposals pending Joshua', () => {
    for (const file of files) {
      const source = readFileSync(new URL(`../../src/features/questions/${file}.ts`, import.meta.url), 'utf8');
      expect(source, file).toMatch(/Owner: \[R\]/);
      expect(source, file).toMatch(/propuesta pendiente de aprobación de Joshua/i);
    }
  });

  it('use no regex lookbehind', () => {
    for (const file of files) {
      const source = readFileSync(new URL(`../../src/features/questions/${file}.ts`, import.meta.url), 'utf8');
      expect(source, file).not.toMatch(/\(\?<[=!]/);
    }
  });
});

/**
 * Asks, answers what was asked, and asks again, until nothing is missing. Returns the
 * field ids in the order they were asked.
 */
function walk(category: Category): string[] {
  const asked: string[] = [];
  let answers: Answers = {};
  for (let round = 0; round < 20; round += 1) {
    const { questions, status } = nextQuestions(category.id, answers);
    if (status === 'completo') return asked;
    const fields = questions.map((q) => category.fields.find((f) => f.id === q.fieldId)!);
    asked.push(...questions.map((q) => q.fieldId));
    answers = { ...answers, ...answersFor(fields) };
  }
  throw new Error('The engine kept asking.');
}

/** Every question the engine can ask in a category, collected while answering them one round at a time. */
function everyQuestion(category: Category): Question[] {
  const all: Question[] = [];
  let answers: Answers = {};
  for (let round = 0; round < 20; round += 1) {
    const { questions, status } = nextQuestions(category.id, answers);
    if (status === 'completo') return all;
    all.push(...questions);
    answers = {
      ...answers,
      ...answersFor(questions.map((q) => category.fields.find((f) => f.id === q.fieldId)!)),
    };
  }
  throw new Error('The engine kept asking.');
}
