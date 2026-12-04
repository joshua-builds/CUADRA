/**
 * Tests for the WebAuthn relying party id.
 *
 * Owner: [R].
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as webauthnConfig from '@/lib/webauthnConfig';
import { getRpId } from '@/lib/webauthnConfig';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('getRpId: valid values', () => {
  it('accepts localhost', () => {
    expect(getRpId('localhost')).toBe('localhost');
  });

  it('accepts a registered domain and its subdomains', () => {
    expect(getRpId('cuadra.pe')).toBe('cuadra.pe');
    expect(getRpId('app.cuadra.pe')).toBe('app.cuadra.pe');
    expect(getRpId('mi-app.cuadra.com.pe')).toBe('mi-app.cuadra.com.pe');
  });

  it('ignores spaces around the value', () => {
    expect(getRpId('  cuadra.pe  ')).toBe('cuadra.pe');
  });

  it('reads VITE_WEBAUTHN_RP_ID when called', () => {
    vi.stubEnv('VITE_WEBAUTHN_RP_ID', 'cuadra.pe');
    expect(getRpId()).toBe('cuadra.pe');
    vi.stubEnv('VITE_WEBAUTHN_RP_ID', 'localhost');
    expect(getRpId()).toBe('localhost');
  });
});

describe('getRpId: missing', () => {
  it('fails with a clear error when the variable is missing or blank', () => {
    for (const value of ['', '   ']) {
      expect(() => getRpId(value), JSON.stringify(value)).toThrow(
        'Missing environment variable VITE_WEBAUTHN_RP_ID. Copy .env.example.',
      );
    }
  });

  it('has no hidden default: an unset variable never turns into localhost', () => {
    vi.stubEnv('VITE_WEBAUTHN_RP_ID', '');
    expect(() => getRpId()).toThrow(/VITE_WEBAUTHN_RP_ID/);
  });
});

describe('getRpId: invalid values', () => {
  it('rejects a value with a scheme', () => {
    for (const value of ['https://cuadra.pe', 'http://localhost', '//cuadra.pe']) {
      expect(() => getRpId(value), value).toThrow(/no scheme, port or path/);
    }
  });

  it('rejects a value with a port', () => {
    for (const value of ['localhost:5173', 'cuadra.pe:443']) {
      expect(() => getRpId(value), value).toThrow(/no scheme, port or path/);
    }
  });

  it('rejects a value with a path, a query or a space inside', () => {
    for (const value of ['cuadra.pe/app', 'cuadra.pe?x=1', 'cuadra .pe', 'cuadra.pe#top']) {
      expect(() => getRpId(value), value).toThrow(/VITE_WEBAUTHN_RP_ID/);
    }
  });

  it('rejects text that is not a domain', () => {
    for (const value of ['.cuadra.pe', 'cuadra.pe.', 'cuadra..pe', '-cuadra.pe', 'cuadra_app.pe', '*.cuadra.pe']) {
      expect(() => getRpId(value), value).toThrow(/VITE_WEBAUTHN_RP_ID/);
    }
  });

  it('rejects an IP address', () => {
    expect(() => getRpId('127.0.0.1')).toThrow(/IP address/);
    expect(() => getRpId('192.168.1.10')).toThrow(/IP address/);
  });

  it('names the variable in every error', () => {
    for (const value of ['', 'https://cuadra.pe', '127.0.0.1']) {
      expect(() => getRpId(value)).toThrow(/VITE_WEBAUTHN_RP_ID/);
    }
  });
});

describe('the module', () => {
  it('no longer exports the RP_ID constant, and keeps RP_NAME', () => {
    expect('RP_ID' in webauthnConfig).toBe(false);
    expect(typeof webauthnConfig.RP_NAME).toBe('string');
  });
});
