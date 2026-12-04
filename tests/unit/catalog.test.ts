/**
 * Tests for the agreement catalog: shape, price rules and texts.
 *
 * Owner: [R].
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  CATEGORY_IDS,
  FALLBACK_CATEGORY_ID,
  type CatalogField,
  type Category,
  type CategoryId,
  type PriceField,
} from '@/features/catalog';
import { MAX_STAGES } from '@/features/stages';
import type { DraftTerms, Role } from '@/shared/types';

const categories: Category[] = CATEGORY_IDS.map((id) => CATALOG[id]);
const TRADES: CategoryId[] = ['pintura', 'gasfiteria', 'albanileria'];

const priceFieldsOf = (category: Category): CatalogField[] => category.fields.filter((f) => f.isPrice);

/** Every piece of text the catalog can show or match on. */
function allTexts(category: Category): string[] {
  return [
    category.label,
    category.description,
    ...category.fields.map((f) => f.label),
    ...category.fields.flatMap((f) => (f.type === 'choice' ? f.choices.map((c) => c.label) : [])),
    ...category.stageSuggestions.map((s) => s.title),
    ...category.signals,
  ];
}

describe('categories', () => {
  it('has the four categories, with unique ids', () => {
    expect([...CATEGORY_IDS]).toEqual(['pintura', 'gasfiteria', 'albanileria', 'generico']);
    expect(new Set(CATEGORY_IDS).size).toBe(CATEGORY_IDS.length);
    expect(Object.keys(CATALOG).sort()).toEqual([...CATEGORY_IDS].sort());
  });

  it('keys each category by its own id', () => {
    for (const id of CATEGORY_IDS) expect(CATALOG[id].id).toBe(id);
  });

  it('gives each category a label and a description, both different from the others', () => {
    expect(new Set(categories.map((c) => c.label)).size).toBe(categories.length);
    expect(new Set(categories.map((c) => c.description)).size).toBe(categories.length);
  });

  it('has exactly one fallback, and it is genérico', () => {
    expect(FALLBACK_CATEGORY_ID).toBe('generico');
    expect(categories.filter((c) => c.isFallback).map((c) => c.id)).toEqual(['generico']);
  });
});

describe('genérico, the fallback', () => {
  const generico = CATALOG.generico;

  it('exists and is complete: what, amount and deadline are required', () => {
    const required = generico.fields.filter((f) => f.required).map((f) => f.termsKey);
    expect(required.sort()).toEqual(['amount', 'deadline', 'what']);
  });

  it('has fields for the rest of an agreement, and typical stages', () => {
    const keys = generico.fields.map((f) => f.termsKey);
    for (const key of ['what', 'amount', 'deadline', 'includes', 'excludes', 'place'] as const) {
      expect(keys, key).toContain(key);
    }
    expect(generico.stageSuggestions.length).toBeGreaterThan(0);
    expect(generico.label.length).toBeGreaterThan(0);
  });

  it('has no signals of its own: it is what is left when none is clear', () => {
    expect(generico.signals).toEqual([]);
  });

  it('asks for less than the trades, never for more', () => {
    const required = (c: Category) => c.fields.filter((f) => f.required).length;
    for (const id of TRADES) expect(required(generico)).toBeLessThan(required(CATALOG[id]));
  });
});

describe('fields', () => {
  it('have an id that is unique inside their category, stable-looking and ASCII', () => {
    for (const category of categories) {
      const ids = category.fields.map((f) => f.id);
      expect(new Set(ids).size, category.id).toBe(ids.length);
      for (const id of ids) expect(id, `${category.id}.${id}`).toMatch(/^[a-z][a-z0-9_]*$/);
    }
  });

  it('have a label that is not empty and is unique inside their category', () => {
    for (const category of categories) {
      const labels = category.fields.map((f) => f.label);
      for (const label of labels) {
        expect(label.trim(), category.id).not.toBe('');
        expect(label, category.id).toBe(label.trim());
      }
      expect(new Set(labels).size, category.id).toBe(labels.length);
    }
  });

  it('mean the same thing in every category that has them', () => {
    const seen = new Map<string, CatalogField>();
    for (const category of categories) {
      for (const field of category.fields) {
        const first = seen.get(field.id);
        if (!first) {
          seen.set(field.id, field);
          continue;
        }
        expect(field.type, field.id).toBe(first.type);
        expect(field.termsKey, field.id).toBe(first.termsKey);
        expect(field.isPrice, field.id).toBe(first.isPrice);
        expect(field.label, field.id).toBe(first.label);
      }
    }
  });

  it('only use the keys a field is meant to have, so no price metadata slips in', () => {
    const allowed = ['id', 'label', 'required', 'termsKey', 'type', 'isPrice', 'inferable', 'choices'];
    for (const category of categories) {
      for (const field of category.fields) {
        for (const key of Object.keys(field)) expect(allowed, `${category.id}.${field.id}.${key}`).toContain(key);
      }
    }
  });

  describe('that fill the agreement', () => {
    const compatible: Record<keyof DraftTerms, CatalogField['type']> = {
      what: 'text',
      amount: 'money',
      deadline: 'date',
      includes: 'list',
      excludes: 'list',
      place: 'text',
    };

    it('point at a real DraftTerms key, at most once per category, with a matching type', () => {
      for (const category of categories) {
        const keys = category.fields.map((f) => f.termsKey).filter((k) => k !== null);
        expect(new Set(keys).size, category.id).toBe(keys.length);
        for (const field of category.fields) {
          if (field.termsKey === null) continue;
          expect(Object.keys(compatible), field.id).toContain(field.termsKey);
          expect(field.type, `${category.id}.${field.id}`).toBe(compatible[field.termsKey]);
        }
      }
    });

    it('require what, amount and deadline in every category, as signableTermsSchema does', () => {
      for (const category of categories) {
        const required = category.fields.filter((f) => f.required).map((f) => f.termsKey);
        for (const key of ['what', 'amount', 'deadline'] as const) {
          expect(required, `${category.id} requires ${key}`).toContain(key);
        }
      }
    });

    it('never require a place: it is kept only when the user chooses to write it', () => {
      for (const category of categories) {
        const place = category.fields.find((f) => f.termsKey === 'place');
        expect(place?.required, category.id).toBe(false);
      }
    });

    it('cover every DraftTerms key in each category', () => {
      for (const category of categories) {
        const keys = category.fields.map((f) => f.termsKey);
        for (const key of Object.keys(compatible)) expect(keys, `${category.id}.${key}`).toContain(key);
      }
    });
  });

  describe('with choices', () => {
    const choiceFields = categories.flatMap((c) =>
      c.fields.flatMap((f) => (f.type === 'choice' ? [{ category: c.id, field: f }] : [])),
    );

    it('exist in every trade', () => {
      for (const id of TRADES) {
        expect(choiceFields.filter((c) => c.category === id).length, id).toBeGreaterThan(0);
      }
    });

    it('offer at least two options with unique ids and real labels', () => {
      for (const { category, field } of choiceFields) {
        expect(field.choices.length, `${category}.${field.id}`).toBeGreaterThanOrEqual(2);
        const ids = field.choices.map((c) => c.id);
        expect(new Set(ids).size, `${category}.${field.id}`).toBe(ids.length);
        for (const choice of field.choices) expect(choice.label.trim()).not.toBe('');
      }
    });

    it('name who puts something with the roles of types.ts', () => {
      const roles: Role[] = ['provider', 'client'];
      for (const { category, field } of choiceFields) {
        const ids = field.choices.map((c) => c.id);
        for (const role of roles) expect(ids, `${category}.${field.id}`).toContain(role);
      }
    });
  });
});

describe('prices and amounts: only the user dictates them', () => {
  it('are the money fields, and nothing else is a price', () => {
    for (const category of categories) {
      for (const field of category.fields) {
        expect(field.isPrice, `${category.id}.${field.id}`).toBe(field.type === 'money');
      }
    }
  });

  it('can never be inferred', () => {
    for (const category of categories) {
      for (const field of priceFieldsOf(category)) {
        expect(field.inferable, `${category.id}.${field.id}`).toBe(false);
      }
    }
  });

  it('are exactly these in each category', () => {
    const ids = (id: CategoryId) => priceFieldsOf(CATALOG[id]).map((f) => f.id);
    for (const id of TRADES) expect(ids(id), id).toEqual(['monto_total', 'monto_materiales']);
    expect(ids('generico')).toEqual(['monto_total']);
  });

  it('include the total amount, which fills the amount of the agreement', () => {
    for (const category of categories) {
      const total = category.fields.find((f) => f.id === 'monto_total');
      expect(total, category.id).toMatchObject({ type: 'money', termsKey: 'amount', required: true });
    }
  });

  it('cannot be marked as inferable: the type refuses it', () => {
    const base = { id: 'x', label: 'x', required: true, termsKey: null } as const;
    // @ts-expect-error a price field cannot be inferable
    const inferablePrice: PriceField = { ...base, type: 'money', isPrice: true, inferable: true };
    // @ts-expect-error a money field must be a price field
    const moneyNotPrice: CatalogField = { ...base, type: 'money', isPrice: false, inferable: false };
    // @ts-expect-error a price field must be money
    const priceNotMoney: CatalogField = { ...base, type: 'text', isPrice: true, inferable: false };
    // The values exist only to be type-checked.
    expect([inferablePrice, moneyNotPrice, priceNotMoney]).toHaveLength(3);
  });

  it('come with no price, range or reference amount anywhere in the catalog', () => {
    for (const category of categories) {
      for (const text of allTexts(category)) {
        expect(text, `${category.id}: ${text}`).not.toMatch(/\d|S\/|\bsoles\b|\bsol\b|\$|d[oó]lar|\bcuesta\b|\bprecio de\b/i);
      }
    }
  });
});

describe('stage suggestions', () => {
  it('exist in every category, within the limit of a stage plan', () => {
    for (const category of categories) {
      expect(category.stageSuggestions.length, category.id).toBeGreaterThan(0);
      expect(category.stageSuggestions.length, category.id).toBeLessThanOrEqual(MAX_STAGES);
    }
  });

  it('have an id unique inside their category and a real title', () => {
    for (const category of categories) {
      const ids = category.stageSuggestions.map((s) => s.id);
      expect(new Set(ids).size, category.id).toBe(ids.length);
      for (const stage of category.stageSuggestions) {
        expect(stage.id, category.id).toMatch(/^[a-z][a-z0-9_]*$/);
        expect(stage.title.trim(), category.id).not.toBe('');
        expect(stage.title.length, category.id).toBeLessThanOrEqual(200);
      }
      const titles = category.stageSuggestions.map((s) => s.title);
      expect(new Set(titles).size, category.id).toBe(titles.length);
    }
  });

  it('carry nothing but a title: no amounts', () => {
    for (const category of categories) {
      for (const stage of category.stageSuggestions) {
        expect(Object.keys(stage).sort(), `${category.id}.${stage.id}`).toEqual(['id', 'title']);
      }
    }
  });
});

describe('signals', () => {
  it('are a short list for each trade', () => {
    for (const id of TRADES) {
      const { signals } = CATALOG[id];
      expect(signals.length, id).toBeGreaterThanOrEqual(5);
      expect(signals.length, id).toBeLessThanOrEqual(15);
    }
  });

  it('are lowercase, trimmed and not empty', () => {
    for (const category of categories) {
      for (const signal of category.signals) {
        expect(signal, category.id).toBe(signal.trim());
        expect(signal, category.id).toBe(signal.toLowerCase());
        expect(signal.length, category.id).toBeGreaterThan(0);
      }
    }
  });

  it('never repeat inside a category or across categories, so no signal is ambiguous', () => {
    const all = categories.flatMap((c) => c.signals);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('texts', () => {
  it('are never empty', () => {
    for (const category of categories) {
      for (const text of allTexts(category)) expect(text.trim(), category.id).not.toBe('');
    }
  });

  it('avoid the words the product bans in the interface', () => {
    const banned = /contrato|firma|firmad|validez|cl[aá]usula|estipulaci[oó]n|hash|blockchain|criptogr[aá]fic|procesar|gestionar|validar/i;
    for (const category of categories) {
      for (const text of allTexts(category)) expect(text, `${category.id}: ${text}`).not.toMatch(banned);
    }
  });

  it('use no exclamation marks and no diminutives', () => {
    for (const category of categories) {
      for (const text of allTexts(category)) {
        expect(text, text).not.toMatch(/[!¡]/);
        // Words ending like a diminutive, minus the verbs and nouns that merely end that way.
        const notDiminutives = ['tramita'];
        const suspects = (text.match(/\b\p{L}+(?:ito|ita|itos|itas)\b/giu) ?? []).map((w) => w.toLowerCase());
        expect(suspects.filter((w) => !notDiminutives.includes(w)), text).toEqual([]);
      }
    }
  });
});

describe('the catalog is plain data', () => {
  it('survives a round trip through JSON unchanged: no functions, dates or undefined', () => {
    expect(JSON.parse(JSON.stringify(CATALOG))).toEqual(CATALOG);
  });

  it('marks every file as proposed and pending Joshua, and as owned by [R]', () => {
    const files = ['index', 'types', 'fields', 'pintura', 'gasfiteria', 'albanileria', 'generico'];
    for (const file of files) {
      const source = readFileSync(new URL(`../../src/features/catalog/${file}.ts`, import.meta.url), 'utf8');
      expect(source, file).toMatch(/Owner: \[R\]/);
      expect(source, file).toMatch(/propuesta pendiente de aprobación de Joshua/i);
    }
  });
});
