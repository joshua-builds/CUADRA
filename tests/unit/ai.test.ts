/**
 * Tests for the AI client interface and its two implementations.
 *
 * Owner: [R].
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AiConfigError,
  AiNotConfiguredError,
  AiResponseError,
  REVIEW_THRESHOLD,
  RealAiClient,
  SimulatedAiClient,
  createAiClient,
  getAiMode,
  setAiTransport,
  structureTerms,
  type AiClient,
  type AiTransport,
  type StructureOptions,
} from '@/lib/ai';
import { applySuggestions } from '@/features/record';
import type { DraftTerms } from '@/shared/types';

const options: StructureOptions = {
  locale: 'es-PE',
  transcript: 'Pintar la fachada de la casa por mil soles',
};

const blank: DraftTerms = {
  what: '',
  amount: null,
  deadline: null,
  includes: [],
  excludes: [],
  place: null,
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setAiTransport(null);
});

describe('AiClient: one interface, two implementations', () => {
  const transport: AiTransport = async () => ({});
  const clients: AiClient[] = [new SimulatedAiClient(), new RealAiClient(transport)];

  it('both answer structure() with an object of all six fields', async () => {
    for (const client of clients) {
      const result = await client.structure(options);
      expect(Object.keys(result).sort(), client.mode).toEqual(
        ['amount', 'deadline', 'excludes', 'includes', 'place', 'what'],
      );
    }
  });

  it('each reports its own mode', () => {
    expect(clients.map((c) => c.mode)).toEqual(['simulated', 'real']);
  });
});

describe('getAiMode', () => {
  it('is simulated when the variable is unset or empty', () => {
    vi.stubEnv('VITE_AI_MODE', '');
    expect(getAiMode()).toBe('simulated');
  });

  it('accepts exactly "simulated" and "real"', () => {
    expect(getAiMode('simulated')).toBe('simulated');
    expect(getAiMode('real')).toBe('real');
  });

  it('rejects any other value with a clear error', () => {
    for (const value of ['mock', 'REAL', 'Real', ' real', 'real ', 'true', '1', 'gemini']) {
      expect(() => getAiMode(value), value).toThrow(AiConfigError);
    }
    expect(() => getAiMode('mock')).toThrow(/VITE_AI_MODE/);
  });

  it('reads the variable when called, not when the file loads', () => {
    vi.stubEnv('VITE_AI_MODE', 'real');
    expect(getAiMode()).toBe('real');
    vi.stubEnv('VITE_AI_MODE', 'simulated');
    expect(getAiMode()).toBe('simulated');
    vi.stubEnv('VITE_AI_MODE', 'bogus');
    expect(() => getAiMode()).toThrow(AiConfigError);
  });
});

describe('createAiClient', () => {
  it('defaults to the simulated client', () => {
    vi.stubEnv('VITE_AI_MODE', '');
    expect(createAiClient()).toBeInstanceOf(SimulatedAiClient);
  });

  it('follows the configuration', () => {
    vi.stubEnv('VITE_AI_MODE', 'real');
    expect(createAiClient()).toBeInstanceOf(RealAiClient);
    vi.stubEnv('VITE_AI_MODE', 'simulated');
    expect(createAiClient()).toBeInstanceOf(SimulatedAiClient);
  });

  it('fails on an unknown mode instead of falling back', () => {
    vi.stubEnv('VITE_AI_MODE', 'bogus');
    expect(() => createAiClient()).toThrow(AiConfigError);
  });

  it('lets the caller pick a mode explicitly', () => {
    vi.stubEnv('VITE_AI_MODE', 'bogus');
    expect(createAiClient('simulated')).toBeInstanceOf(SimulatedAiClient);
    expect(createAiClient('real')).toBeInstanceOf(RealAiClient);
  });
});

describe('SimulatedAiClient', () => {
  const client = new SimulatedAiClient();

  it('gives the same answer for the same transcript, every time', async () => {
    const first = await client.structure(options);
    for (let i = 0; i < 25; i += 1) {
      expect(await client.structure(options)).toEqual(first);
    }
    expect(await new SimulatedAiClient().structure(options)).toEqual(first);
  });

  it('does not depend on the locale', async () => {
    const es = await client.structure(options);
    const en = await client.structure({ ...options, locale: 'en-US' });
    expect(en).toEqual(es);
  });

  it('fills the description from the transcript at a confidence above the threshold', async () => {
    const result = await client.structure(options);
    expect(result.what?.value).toBe(options.transcript);
    expect(result.what!.confidence).toBeGreaterThanOrEqual(REVIEW_THRESHOLD);
  });

  it('includes one field below the threshold, so the blank path is exercised', async () => {
    const result = await client.structure(options);
    expect(result.amount).not.toBeNull();
    expect(result.amount!.confidence).toBeLessThan(REVIEW_THRESHOLD);
    expect(result.amount!.value).toEqual({ minorUnits: 100_000, currency: 'PEN' });
  });

  it('leaves the other fields without a suggestion', async () => {
    const result = await client.structure(options);
    expect([result.deadline, result.includes, result.excludes, result.place]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it('trims the transcript, cuts it at 200 characters, and gives nothing for a near-empty one', async () => {
    expect((await client.structure({ ...options, transcript: '  hola mundo  ' })).what?.value).toBe(
      'hola mundo',
    );
    const long = await client.structure({ ...options, transcript: 'a'.repeat(500) });
    expect(long.what?.value).toHaveLength(200);
    expect((await client.structure({ ...options, transcript: '   ' })).what).toBeNull();
    expect((await client.structure({ ...options, transcript: 'ab' })).what).toBeNull();
  });

  it('works with applySuggestions: the description is kept and the amount stays blank', async () => {
    const draft = applySuggestions(await client.structure(options), blank);
    expect(draft.what).toBe(options.transcript);
    expect(draft.amount).toBeNull();
  });

  it('makes no network call and sets no timer', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.useFakeTimers();
    await client.structure(options);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('RealAiClient without a transport', () => {
  it('fails with AiNotConfiguredError and says what to do', async () => {
    const client = new RealAiClient();
    await expect(client.structure(options)).rejects.toBeInstanceOf(AiNotConfiguredError);
    await expect(client.structure(options)).rejects.toThrow(/simulated/);
  });

  it('does the same when the transport is explicitly null', async () => {
    await expect(new RealAiClient(null).structure(options)).rejects.toBeInstanceOf(
      AiNotConfiguredError,
    );
  });
});

describe('RealAiClient with an injected transport', () => {
  const good = {
    what: { value: 'Pintar la fachada', confidence: 0.92 },
    amount: { value: { minorUnits: 100_000, currency: 'PEN' }, confidence: 0.8 },
    deadline: { value: '2025-12-20', confidence: 0.75 },
    includes: { value: ['Pintura'], confidence: 0.7 },
    excludes: null,
    place: { value: 'Los Olivos', confidence: 0.6 },
  };

  it('hands the options to the transport unchanged', async () => {
    const transport = vi.fn(async () => good);
    await new RealAiClient(transport).structure(options);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport).toHaveBeenCalledWith(options);
  });

  it('returns the parsed suggestions', async () => {
    const result = await new RealAiClient(async () => good).structure(options);
    expect(result.what).toEqual({ value: 'Pintar la fachada', confidence: 0.92 });
    expect(result.amount).toEqual({ value: { minorUnits: 100_000, currency: 'PEN' }, confidence: 0.8 });
    expect(result.excludes).toBeNull();
  });

  it('turns a field that fails its schema into blank and keeps the others', async () => {
    const raw = {
      ...good,
      what: { value: 'a', confidence: 0.99 },
      amount: { value: { minorUnits: 12.5, currency: 'PEN' }, confidence: 0.99 },
      deadline: { value: '20/12/2025', confidence: 0.99 },
    };
    const result = await new RealAiClient(async () => raw).structure(options);
    expect([result.what, result.amount, result.deadline]).toEqual([null, null, null]);
    expect(result.place).toEqual({ value: 'Los Olivos', confidence: 0.6 });
  });

  it('turns a missing field or a confidence that is not a number into blank', async () => {
    const raw = { what: { value: 'Pintar la fachada', confidence: '0.9' }, amount: 'caro' };
    const result = await new RealAiClient(async () => raw).structure(options);
    expect(Object.values(result)).toEqual([null, null, null, null, null, null]);
  });

  it('passes an out-of-range confidence through, because applySuggestions treats it as low', async () => {
    const raw = { ...good, what: { value: 'Pintar la fachada', confidence: 1.5 } };
    const result = await new RealAiClient(async () => raw).structure(options);
    expect(result.what?.confidence).toBe(1.5);
    expect(applySuggestions(result, blank).what).toBe('');
  });

  it('rejects an answer that is not an object of suggestions', async () => {
    for (const raw of ['texto', 42, null, undefined, ['x']]) {
      await expect(new RealAiClient(async () => raw).structure(options), String(raw)).rejects.toBeInstanceOf(
        AiResponseError,
      );
    }
  });

  it('lets a transport failure through', async () => {
    const client = new RealAiClient(async () => {
      throw new Error('network down');
    });
    await expect(client.structure(options)).rejects.toThrow('network down');
  });
});

describe('structureTerms keeps its signature and follows the configuration', () => {
  it('answers like the simulated client by default', async () => {
    vi.stubEnv('VITE_AI_MODE', '');
    expect(await structureTerms(options)).toEqual(await new SimulatedAiClient().structure(options));
  });

  it('rejects with the config error for an unknown mode', async () => {
    vi.stubEnv('VITE_AI_MODE', 'bogus');
    await expect(structureTerms(options)).rejects.toBeInstanceOf(AiConfigError);
  });

  it('rejects with AiNotConfiguredError in real mode until a transport is injected', async () => {
    vi.stubEnv('VITE_AI_MODE', 'real');
    await expect(structureTerms(options)).rejects.toBeInstanceOf(AiNotConfiguredError);
  });

  it('uses the injected transport in real mode, and not in simulated mode', async () => {
    const transport = vi.fn(async () => ({ what: { value: 'Desde el transporte', confidence: 0.9 } }));
    setAiTransport(transport);

    vi.stubEnv('VITE_AI_MODE', 'real');
    expect((await structureTerms(options)).what?.value).toBe('Desde el transporte');
    expect(transport).toHaveBeenCalledTimes(1);

    vi.stubEnv('VITE_AI_MODE', 'simulated');
    expect((await structureTerms(options)).what?.value).toBe(options.transcript);
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
