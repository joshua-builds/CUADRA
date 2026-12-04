import { describe, expect, it } from 'vitest';
import { REVIEW_THRESHOLD, type SuggestedTerms } from '@/lib/ai';
import { applySuggestions } from '@/features/record';
import type { DraftTerms } from '@/shared/types';

const blank: DraftTerms = {
  what: '',
  amount: null,
  deadline: null,
  includes: [],
  excludes: [],
  place: null,
};

const none: SuggestedTerms = {
  what: null,
  amount: null,
  deadline: null,
  includes: null,
  excludes: null,
  place: null,
};

const sure = <T>(value: T, confidence = 0.9) => ({ value, confidence });

const everything: SuggestedTerms = {
  what: sure('Pintar la fachada'),
  amount: sure({ minorUnits: 125_000, currency: 'PEN' as const }),
  deadline: sure('2025-12-20'),
  includes: sure(['Pintura']),
  excludes: sure(['Andamio']),
  place: sure('Los Olivos'),
};

describe('the threshold', () => {
  it('is 0.7 for now, to be calibrated with real use', () => {
    expect(REVIEW_THRESHOLD).toBe(0.7);
  });
});

describe('applySuggestions: filling blanks', () => {
  it('fills every blank field from confident suggestions', () => {
    expect(applySuggestions(everything, blank)).toEqual({
      what: 'Pintar la fachada',
      amount: { minorUnits: 125_000, currency: 'PEN' },
      deadline: '2025-12-20',
      includes: ['Pintura'],
      excludes: ['Andamio'],
      place: 'Los Olivos',
    });
  });

  it('keeps a suggestion at exactly the threshold and drops one just below', () => {
    const at = applySuggestions({ ...none, what: sure('Pintar la fachada', 0.7) }, blank);
    expect(at.what).toBe('Pintar la fachada');
    const below = applySuggestions({ ...none, what: sure('Pintar la fachada', 0.6999) }, blank);
    expect(below.what).toBe('');
  });

  it('returns the draft unchanged when there are no suggestions', () => {
    expect(applySuggestions(none, blank)).toEqual(blank);
  });

  it('treats a field that is only spaces as blank', () => {
    const out = applySuggestions(everything, { ...blank, what: '   ' });
    expect(out.what).toBe('Pintar la fachada');
  });

  it('trims a suggested text as user input is trimmed', () => {
    const out = applySuggestions({ ...none, what: sure('  Pintar la fachada  ') }, blank);
    expect(out.what).toBe('Pintar la fachada');
  });

  it('tolerates a suggestion that is missing from the object', () => {
    const out = applySuggestions({} as SuggestedTerms, blank);
    expect(out).toEqual(blank);
  });

  it('keeps a field blank when the confident suggestion is null', () => {
    const out = applySuggestions({ ...none, amount: sure(null), place: sure(null) }, blank);
    expect(out.amount).toBeNull();
    expect(out.place).toBeNull();
  });
});

describe('applySuggestions: never overwrites the user', () => {
  const written: DraftTerms = {
    what: 'Instalar un piso',
    amount: { minorUnits: 500_000, currency: 'PEN' },
    deadline: '2026-01-10',
    includes: ['Material'],
    excludes: ['Transporte'],
    place: 'Miraflores',
  };

  it('keeps every field the user already filled', () => {
    expect(applySuggestions(everything, written)).toEqual(written);
  });

  it('fills only the blank fields in a partly filled draft', () => {
    const out = applySuggestions(everything, { ...blank, what: 'Instalar un piso' });
    expect(out.what).toBe('Instalar un piso');
    expect(out.amount).toEqual({ minorUnits: 125_000, currency: 'PEN' });
  });

  it('keeps a list the user wrote even when the suggestion is confident', () => {
    const out = applySuggestions(everything, { ...blank, includes: ['Material'] });
    expect(out.includes).toEqual(['Material']);
    expect(out.excludes).toEqual(['Andamio']);
  });
});

describe('applySuggestions: low or invalid confidence', () => {
  it('leaves the field blank for confidence outside 0 to 1 or not a number', () => {
    const bad = [Number.NaN, -0.1, 1.1, 2, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const confidence of bad) {
      const out = applySuggestions({ ...none, what: sure('Pintar la fachada', confidence) }, blank);
      expect(out.what, String(confidence)).toBe('');
    }
  });

  it('leaves the field blank when confidence is not a number at all', () => {
    const odd = { value: 'Pintar la fachada', confidence: '0.9' } as unknown as SuggestedTerms['what'];
    expect(applySuggestions({ ...none, what: odd }, blank).what).toBe('');
  });

  it('accepts confidence of exactly 1', () => {
    expect(applySuggestions({ ...none, what: sure('Pintar la fachada', 1) }, blank).what).toBe(
      'Pintar la fachada',
    );
  });
});

describe('applySuggestions: suggested values are parsed like user input', () => {
  it('drops a text that is too short', () => {
    expect(applySuggestions({ ...none, what: sure('a') }, blank).what).toBe('');
  });

  it('drops an amount that is not a whole number of minor units', () => {
    const amount = sure({ minorUnits: 1250.5, currency: 'PEN' as const });
    expect(applySuggestions({ ...none, amount }, blank).amount).toBeNull();
  });

  it('drops an amount in an unknown currency', () => {
    const amount = sure({ minorUnits: 1000, currency: 'EUR' } as unknown as { minorUnits: number; currency: 'PEN' });
    expect(applySuggestions({ ...none, amount }, blank).amount).toBeNull();
  });

  it('drops a malformed date', () => {
    expect(applySuggestions({ ...none, deadline: sure('20/12/2025') }, blank).deadline).toBeNull();
  });

  it('drops a list with an empty item rather than keeping part of it', () => {
    const out = applySuggestions({ ...none, includes: sure(['Pintura', '']) }, blank);
    expect(out.includes).toEqual([]);
  });
});

describe('applySuggestions: purity', () => {
  it('does not change its inputs', () => {
    const current: DraftTerms = { ...blank, includes: ['Material'] };
    const currentCopy = structuredClone(current);
    const suggestedCopy = structuredClone(everything);
    applySuggestions(everything, current);
    expect(current).toEqual(currentCopy);
    expect(everything).toEqual(suggestedCopy);
  });

  it('returns lists that are not shared with the input', () => {
    const current: DraftTerms = { ...blank, includes: ['Material'] };
    const out = applySuggestions(none, current);
    expect(out.includes).toEqual(['Material']);
    expect(out.includes).not.toBe(current.includes);
  });
});
