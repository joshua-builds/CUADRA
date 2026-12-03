import { describe, expect, it } from 'vitest';
import {
  CANONICAL_VERSION,
  CanonicalizationError,
  canonicalizeTerms,
  computeContentHash,
  sha256Hex,
} from '@/features/agreements/contentHash';
import { sha256Schema } from '@/shared/schemas';
import type { DraftTerms } from '@/shared/types';

const base: DraftTerms = {
  what: 'Pintar la fachada de la casa',
  amount: { minorUnits: 125_000, currency: 'PEN' },
  deadline: '2025-12-20',
  includes: ['Pintura', 'Andamio'],
  excludes: ['Resane de grietas'],
  place: 'Av. Los Olivos 123',
};

describe('sha256Hex', () => {
  it('matches the published SHA-256 test vectors', async () => {
    expect(await sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('canonicalizeTerms', () => {
  it('writes keys in a fixed order, led by the version', () => {
    const out = canonicalizeTerms(base);
    expect(out.startsWith(`${CANONICAL_VERSION}\n{"what":`)).toBe(true);
    const keys = ['what', 'amount', 'deadline', 'includes', 'excludes', 'place'];
    const positions = keys.map((k) => out.indexOf(`"${k}":`));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(positions.every((p) => p >= 0)).toBe(true);
  });

  it('does not depend on the key order of the input object', () => {
    const shuffled = {
      place: base.place,
      excludes: base.excludes,
      deadline: base.deadline,
      amount: { currency: 'PEN', minorUnits: 125_000 },
      includes: base.includes,
      what: base.what,
    } as DraftTerms;
    expect(canonicalizeTerms(shuffled)).toBe(canonicalizeTerms(base));
  });

  it('ignores keys the type does not declare', () => {
    const extra = { ...base, note: 'x', fingerprint: 'y' } as unknown as DraftTerms;
    expect(canonicalizeTerms(extra)).toBe(canonicalizeTerms(base));
  });

  it('trims text and normalises Unicode to NFC', () => {
    const composed = { ...base, what: 'Instalación eléctrica' };
    const decomposed = { ...base, what: '  Instalación eléctrica \n'.normalize('NFD') };
    expect(canonicalizeTerms(decomposed)).toBe(canonicalizeTerms(composed));
  });

  it('keeps null and empty string apart', () => {
    expect(canonicalizeTerms({ ...base, place: null })).not.toBe(
      canonicalizeTerms({ ...base, place: '' }),
    );
  });

  it('keeps text from escaping its field', () => {
    const crafted = { ...base, what: 'a","amount":null,"x":"b' };
    const plain = { ...base, what: 'a', amount: null };
    expect(canonicalizeTerms(crafted)).not.toBe(canonicalizeTerms(plain));
  });

  it('rejects amounts that are not integers of minor units', () => {
    const bad = [1250.5, Number.NaN, Number.POSITIVE_INFINITY, -1, 2 ** 53];
    for (const minorUnits of bad) {
      expect(
        () => canonicalizeTerms({ ...base, amount: { minorUnits, currency: 'PEN' } }),
        String(minorUnits),
      ).toThrow(CanonicalizationError);
    }
  });

  it('rejects an unknown currency', () => {
    const amount = { minorUnits: 100, currency: 'EUR' } as unknown as DraftTerms['amount'];
    expect(() => canonicalizeTerms({ ...base, amount })).toThrow(CanonicalizationError);
  });

  it('accepts a draft with no amount yet', () => {
    expect(() => canonicalizeTerms({ ...base, amount: null })).not.toThrow();
  });
});

describe('computeContentHash', () => {
  it('returns lowercase hex that passes the shared SHA-256 schema', async () => {
    expect(sha256Schema.safeParse(await computeContentHash(base)).success).toBe(true);
  });

  it('is deterministic', async () => {
    expect(await computeContentHash(base)).toBe(await computeContentHash({ ...base }));
  });

  it('changes when any field changes', async () => {
    const original = await computeContentHash(base);
    const variants: DraftTerms[] = [
      { ...base, what: 'Pintar la fachada del local' },
      { ...base, amount: { minorUnits: 125_001, currency: 'PEN' } },
      { ...base, amount: { minorUnits: 125_000, currency: 'USD' } },
      { ...base, amount: null },
      { ...base, deadline: '2025-12-21' },
      { ...base, deadline: null },
      { ...base, includes: ['Pintura'] },
      { ...base, excludes: [] },
      { ...base, place: null },
    ];
    for (const variant of variants) {
      expect(await computeContentHash(variant)).not.toBe(original);
    }
  });

  it('keeps list order significant', async () => {
    const swapped = { ...base, includes: ['Andamio', 'Pintura'] };
    expect(await computeContentHash(swapped)).not.toBe(await computeContentHash(base));
  });

  it('does not confuse an item moved between includes and excludes', async () => {
    const a = { ...base, includes: ['A', 'B'], excludes: [] };
    const b = { ...base, includes: ['A'], excludes: ['B'] };
    expect(await computeContentHash(a)).not.toBe(await computeContentHash(b));
  });

  it('does not change with surrounding whitespace', async () => {
    const padded = { ...base, what: `  ${base.what}  `, includes: [' Pintura ', 'Andamio'] };
    expect(await computeContentHash(padded)).toBe(await computeContentHash(base));
  });

  // Format freeze. If this fails, the canonical format changed and every stored
  // hash would stop verifying. Do not update the value to make it pass. Bump
  // CANONICAL_VERSION and keep the old serializer instead.
  it('keeps the version 1 format frozen', async () => {
    expect(canonicalizeTerms(base)).toBe(
      'cuadra.terms.v1\n' +
        '{"what":"Pintar la fachada de la casa",' +
        '"amount":{"minorUnits":125000,"currency":"PEN"},' +
        '"deadline":"2025-12-20",' +
        '"includes":["Pintura","Andamio"],' +
        '"excludes":["Resane de grietas"],' +
        '"place":"Av. Los Olivos 123"}',
    );
    expect(await computeContentHash(base)).toBe('f8ba4bc86e370012fc732b558c5b5a98ea0648523bbe187cdd11cc74cd03eea3');
  });
});
