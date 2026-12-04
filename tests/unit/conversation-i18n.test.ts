import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CURRENT_NOTICE_VERSION, NOTICE_KEY, NOTICE_TEXT_BY_VERSION } from '@/features/consent';
import en from '@/i18n/en.json';
import es from '@/i18n/es.json';

const ES = es as Record<string, string>;
const EN = en as Record<string, string>;
const OURS = Object.keys(ES).filter((k) => k.startsWith('cuadrito.') || k.startsWith('session.'));

/** Every 'cuadrito.x' or 'session.x' literal in the conversation, consent and session code. */
function keysUsedInCode(): string[] {
  const dirs = ['src/features/conversation', 'src/features/session', 'src/features/consent'];
  const found = new Set<string>();
  for (const dir of dirs) {
    for (const f of readdirSync(dir)) {
      const code = readFileSync(join(dir, f), 'utf8');
      for (const m of code.matchAll(/'((?:cuadrito|session)\.[A-Za-z.]+)'/g)) found.add(m[1] as string);
    }
  }
  return [...found];
}

describe("Cuadrito's script in i18n", () => {
  it('every key used in the code exists in Spanish and English', () => {
    const used = keysUsedInCode();
    expect(used.length).toBeGreaterThan(30);
    for (const k of used) {
      expect(ES[k], `es: ${k}`).toBeTypeOf('string');
      expect(EN[k], `en: ${k}`).toBeTypeOf('string');
    }
  });

  it('Spanish and English carry the same keys', () => {
    for (const k of OURS) expect(EN[k], k).toBeTypeOf('string');
    const enOurs = Object.keys(EN).filter((k) => k.startsWith('cuadrito.') || k.startsWith('session.'));
    expect(enOurs.sort()).toEqual([...OURS].sort());
  });

  it('uses none of the banned words, and never "usted"', () => {
    const banned = /\b(contrato|firma legal|validez legal|cl[aá]usula|estipulaci[oó]n|hash|sha-?256|blockchain|criptogr[aá]fico|autenticaci[oó]n biom[eé]trica|procesar|gestionar|validar|usted)\b/i;
    for (const k of OURS) expect(ES[k], k).not.toMatch(banned);
    const bannedEn = /\b(legal contract|legal signature|legally binding|hash|sha-?256|blockchain)\b/i;
    for (const k of OURS) expect(EN[k], k).not.toMatch(bannedEn);
  });

  it('has no exclamation marks: a money decision is not a celebration', () => {
    for (const k of OURS) {
      expect(ES[k], k).not.toMatch(/[!¡]/);
      expect(EN[k], k).not.toMatch(/!/);
    }
  });

  it('tells the person when to talk', () => {
    expect(ES['cuadrito.speakNow']).toBe('Habla ahora.');
  });
});

describe('the spoken notice is pinned to its version', () => {
  it('the current notice is the exact text agreed for this version, in both languages', () => {
    const pinned = NOTICE_TEXT_BY_VERSION[CURRENT_NOTICE_VERSION];
    expect(pinned).toBeDefined();
    expect(ES[NOTICE_KEY]).toBe(pinned?.es);
    expect(EN[NOTICE_KEY]).toBe(pinned?.en);
  });

  it('says where the voice goes, that in Chrome it is Google, and that the person can stop', () => {
    expect(ES[NOTICE_KEY]).toContain('tu navegador la envía a un servicio de internet');
    expect(ES[NOTICE_KEY]).toContain('En Chrome, ese servicio es de Google');
    expect(ES[NOTICE_KEY]).toContain('Puedes parar cuando quieras');
    expect(EN[NOTICE_KEY]).toContain('In Chrome, that service belongs to Google');
  });

  it('keeps the old notice versions, so earlier consents still read back', () => {
    expect(Object.keys(NOTICE_TEXT_BY_VERSION)).toContain('cuadrito-2026-12-a');
  });
});
