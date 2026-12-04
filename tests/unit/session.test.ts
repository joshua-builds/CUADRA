import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isAcceptable } from '@/features/consent';
import { checkNickname } from '@/features/session';

describe('checkNickname', () => {
  it.each([
    ['Rogelio', 'Rogelio'],
    ['  Maestro   Rogelio  ', 'Maestro Rogelio'],
    ['Sra. Mendoza', 'Sra. Mendoza'],
    ['Pepe 2', 'Pepe 2'],
  ])('accepts "%s" as "%s"', (raw, value) => {
    expect(checkNickname(raw)).toEqual({ ok: true, value });
  });

  it.each([
    ['', 'empty'],
    ['    ', 'empty'],
    ['x'.repeat(121), 'too_long'],
    ['45781236', 'looks_like_number'],
    ['987 654 321', 'looks_like_number'],
    ['Juan 987654321', 'looks_like_number'],
    ['+51 999 888 777', 'looks_like_number'],
  ])('refuses "%s" (%s)', (raw, reason) => {
    expect(checkNickname(raw)).toEqual({ ok: false, reason });
  });

  it('refuses any DNI-length or phone-length number, however it is written', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[0-9]{8,9}$/), fc.constantFrom('', ' ', 'Juan ', 'DNI '), (digits, prefix) => {
        expect(checkNickname(prefix + digits).ok).toBe(false);
      }),
    );
  });
});

describe('consent acceptability, the same check the rules make', () => {
  const v = 'cuadrito-2026-12-b';

  it('a spoken notice counts only when heard to the end', () => {
    expect(isAcceptable({ noticeVersion: v, channel: 'audio', heard: true, locale: 'es' })).toBe(true);
    expect(isAcceptable({ noticeVersion: v, channel: 'audio', heard: false, locale: 'es' })).toBe(false);
  });

  it('a notice read as text counts, and is recorded as read', () => {
    expect(isAcceptable({ noticeVersion: v, channel: 'text', heard: false, locale: 'es' })).toBe(true);
  });

  it('an unknown notice version does not count', () => {
    expect(isAcceptable({ noticeVersion: 'v0', channel: 'audio', heard: true, locale: 'es' })).toBe(false);
  });
});
