import { describe, expect, it } from 'vitest';
import { INVITE_TTL_MS, TOKEN_BYTES, generateToken, hashToken, inviteLink } from '@/features/confirmation/invites';
import { inviteSchema } from '@/shared/schemas';

describe('generateToken', () => {
  it('carries 128 bits as 22 base64url characters', () => {
    expect(TOKEN_BYTES).toBe(16);
    for (let i = 0; i < 50; i++) expect(generateToken()).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it('never repeats, so a link cannot be guessed from another', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) seen.add(generateToken());
    expect(seen.size).toBe(2000);
  });

  it('is accepted by the shared invite schema', () => {
    expect(inviteSchema.shape.token.safeParse(generateToken()).success).toBe(true);
  });
});

describe('hashToken', () => {
  it('is the SHA-256 of the token as lowercase hex', async () => {
    // FIPS 180-2 test vector for "abc".
    expect(await hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('is deterministic and different for different tokens', async () => {
    const a = generateToken();
    const b = generateToken();
    expect(await hashToken(a)).toBe(await hashToken(a));
    expect(await hashToken(a)).not.toBe(await hashToken(b));
    expect(await hashToken(a)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('does not contain the token', async () => {
    const token = generateToken();
    expect(await hashToken(token)).not.toContain(token);
  });
});

describe('inviteLink', () => {
  it('builds the route the counterpart opens', () => {
    expect(inviteLink('https://cuadra.example', 'abc')).toBe('https://cuadra.example/c/abc');
  });

  it('does not double the slash', () => {
    expect(inviteLink('https://cuadra.example/', 'abc')).toBe('https://cuadra.example/c/abc');
  });
});

describe('INVITE_TTL_MS', () => {
  it('stays under the 72 hour ceiling in the rules, with room for a fast clock', () => {
    expect(INVITE_TTL_MS).toBeLessThan(72 * 3_600_000);
    expect(INVITE_TTL_MS).toBeGreaterThanOrEqual(48 * 3_600_000);
  });
});
