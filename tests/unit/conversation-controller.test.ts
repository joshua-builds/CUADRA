import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordingTts, scriptedStt, silentTts, type Microphone } from '@/features/conversation/adapters';
import { createConversation } from '@/features/conversation/controller';
import type { ConversationEngine, EngineTurn } from '@/features/conversation/engine';
import { translate } from '@/i18n';
import { money, question, text, turn } from './helpers/conversation';

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

const grantedMic: Microphone = { request: async () => 'granted' };
const deniedMic: Microphone = { request: async () => 'denied' };

function engineOf(turns: EngineTurn[]): ConversationEngine & { calls: string[] } {
  const calls: string[] = [];
  let i = 0;
  return {
    calls,
    async turn(input) {
      calls.push(input.utterance);
      return turns[i++] ?? turn();
    },
  };
}

/** Real i18n, so every key the machine uses must exist. */
const t = translate;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a whole conversation, from the tap to the draft', () => {
  it('runs end to end with fake voice in and out, and nothing is logged', async () => {
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m));
    const tts = recordingTts();
    const consents: Array<{ channel: string; heard: boolean }> = [];
    let draft: unknown = null;
    const engine = engineOf([
      // A real i18n key: the controller renders every line, and a missing key throws in development.
      turn({ noted: [text('what', 'pintar la sala')], question: { ...question('amount'), key: 'cuadrito.ask.what' } }),
      turn({ noted: [money(80_000, '800 soles')], missing: [{ field: 'deadline', labelKey: 'cuadrito.field.deadline' }] }),
    ]);
    const c = createConversation({
      stt: scriptedStt(['quiero pintar la sala', 'cobro 800 soles', 'sí, está bien']),
      tts,
      mic: grantedMic,
      engine,
      t,
      recordConsent: async (input) => {
        consents.push(input);
      },
      onDraft: (d) => {
        draft = d;
      },
    });

    c.send({ type: 'TAP_START', ttsAvailable: true });
    for (let i = 0; i < 30; i++) {
      await flush();
      await vi.advanceTimersByTimeAsync(1);
    }

    expect(consents).toEqual([{ channel: 'audio', heard: true }]);
    expect(engine.calls).toEqual(['quiero pintar la sala', 'cobro 800 soles']);
    expect(c.getState().stage).toBe('done');
    expect(draft).toMatchObject({ unverified: false });
    expect(Object.keys((draft as { notes: object }).notes).sort()).toEqual(['amount', 'what']);

    // The first thing spoken is the notice, word for word.
    expect(tts.spoken[0]).toBe(translate('cuadrito.notice'));
    // "Habla ahora" every time the microphone opened.
    expect(tts.spoken.filter((s) => s.endsWith(translate('cuadrito.speakNow'))).length).toBeGreaterThanOrEqual(3);
    // The summary reads the amount and "no definido" for the missing date.
    const summary = tts.spoken.find((s) => s.includes(translate('cuadrito.summary.intro'))) ?? '';
    expect(summary).toContain('S/ 800.00');
    expect(summary).toContain('no definido');

    for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
    c.dispose();
  });

  it('the caption on screen is exactly the text spoken', async () => {
    const tts = recordingTts();
    const c = createConversation({ stt: scriptedStt([]), tts, mic: grantedMic, engine: engineOf([]), t, recordConsent: async () => undefined });
    c.send({ type: 'TAP_START', ttsAvailable: true });
    expect(c.getCaption().join(' ')).toBe(tts.spoken[0]);
    await flush();
    await flush();
    expect(c.getCaption().join(' ')).toBe(tts.spoken.at(-1));
    c.dispose();
  });
});

describe('fallbacks', () => {
  it('a denied microphone continues in text mode', async () => {
    const c = createConversation({ stt: scriptedStt([]), tts: recordingTts(), mic: deniedMic, engine: engineOf([]), t, recordConsent: async () => undefined });
    c.send({ type: 'TAP_START', ttsAvailable: true });
    for (let i = 0; i < 10; i++) await flush();
    expect(c.getState().mode).toBe('text');
    expect(c.getState().textReason).toBe('mic_denied');
    c.dispose();
  });

  it('a browser without speech recognition goes to text without asking for the microphone', async () => {
    const request = vi.fn(async () => 'granted' as const);
    const c = createConversation({
      stt: { available: false, start: () => undefined, stop: () => undefined },
      tts: silentTts(),
      mic: { request },
      engine: engineOf([]),
      t,
      recordConsent: async () => undefined,
    });
    c.send({ type: 'TAP_START', ttsAvailable: false });
    c.send({ type: 'NOTICE_ACK_TEXT' });
    for (let i = 0; i < 10; i++) await flush();
    expect(c.getState().mode).toBe('text');
    expect(request).not.toHaveBeenCalled();
    c.dispose();
  });

  it('an engine that never answers falls back to text after the timeout, marked unverified', async () => {
    const c = createConversation({
      stt: scriptedStt(['pintar la sala']),
      tts: recordingTts(),
      mic: grantedMic,
      engine: { turn: () => new Promise(() => undefined) },
      t,
      recordConsent: async () => undefined,
      engineTimeoutMs: 1000,
    });
    c.send({ type: 'TAP_START', ttsAvailable: true });
    for (let i = 0; i < 10; i++) {
      await flush();
      await vi.advanceTimersByTimeAsync(1);
    }
    expect(c.getState().mode).toBe('processing');
    await vi.advanceTimersByTimeAsync(1000);
    await flush();
    expect(c.getState().unverified).toBe(true);
    expect(c.getState().input).toBe('text');
    c.dispose();
  });

  it('a consent that cannot be saved never opens the microphone', async () => {
    const request = vi.fn(async () => 'granted' as const);
    const c = createConversation({
      stt: scriptedStt([]),
      tts: recordingTts(),
      mic: { request },
      engine: engineOf([]),
      t,
      recordConsent: async () => {
        throw new Error('offline');
      },
    });
    c.send({ type: 'TAP_START', ttsAvailable: true });
    for (let i = 0; i < 10; i++) await flush();
    expect(request).not.toHaveBeenCalled();
    expect(c.getState().mode).toBe('welcome');
    c.dispose();
  });
});

describe('silence timers', () => {
  it('re-asks once after the first quiet spell, then offers to type after the second', async () => {
    const tts = recordingTts();
    const c = createConversation({ stt: scriptedStt([]), tts, mic: grantedMic, engine: engineOf([]), t, recordConsent: async () => undefined, silenceMs: [6000, 6000] });
    c.send({ type: 'TAP_START', ttsAvailable: true });
    for (let i = 0; i < 10; i++) await flush();
    expect(c.getState().mode).toBe('listening');

    await vi.advanceTimersByTimeAsync(5999);
    expect(c.getState().silenceStrikes).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(tts.spoken.at(-1)).toContain(translate('cuadrito.silence.stillThere'));

    await vi.advanceTimersByTimeAsync(6000);
    await flush();
    expect(tts.spoken.at(-1)).toBe(translate('cuadrito.silence.offer'));
    expect(c.getState().mode).toBe('paused');
    c.dispose();
  });

  it('dispose stops every timer, so nothing fires afterwards', async () => {
    const tts = recordingTts();
    const c = createConversation({ stt: scriptedStt([]), tts, mic: grantedMic, engine: engineOf([]), t, recordConsent: async () => undefined });
    c.send({ type: 'TAP_START', ttsAvailable: true });
    for (let i = 0; i < 10; i++) await flush();
    const count = tts.spoken.length;
    c.dispose();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(tts.spoken.length).toBe(count);
  });
});
