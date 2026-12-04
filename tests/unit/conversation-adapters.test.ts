import { describe, expect, it, vi } from 'vitest';
import {
  AUDIO_ONLY,
  browserMicrophone,
  pickVoice,
  scriptedStt,
  silentTts,
  synthesisTts,
  webSpeechStt,
  type SttHandlers,
} from '@/features/conversation/adapters';

describe('the microphone is audio only, never the camera', () => {
  it('passes exactly { audio: true, video: false }', async () => {
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] }));
    await browserMicrophone({ getUserMedia }).request();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true, video: false });
    expect(AUDIO_ONLY).toEqual({ audio: true, video: false });
    expect(Object.isFrozen(AUDIO_ONLY)).toBe(true);
  });

  it('releases the tracks right after the permission prompt', async () => {
    const stop = vi.fn();
    await browserMicrophone({ getUserMedia: async () => ({ getTracks: () => [{ stop }, { stop }] }) }).request();
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'unavailable'],
  ])('maps %s to %s', async (name, expected) => {
    const mic = browserMicrophone({
      getUserMedia: async () => {
        throw Object.assign(new Error('x'), { name });
      },
    });
    expect(await mic.request()).toBe(expected);
  });

  it('is unavailable when the browser has no media devices', async () => {
    expect(await browserMicrophone(undefined).request()).toBe('unavailable');
  });

  it('no source file asks for video', async () => {
    const { readFileSync, readdirSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(p)) files.push(p);
      }
    };
    walk('src');
    for (const f of files) {
      const code = readFileSync(f, 'utf8');
      expect(code, f).not.toMatch(/video\s*:\s*true/);
      expect(code, f).not.toMatch(/facingMode/);
    }
  });
});

class FakeRecognition {
  static last: FakeRecognition | null = null;
  lang = '';
  continuous = true;
  interimResults = false;
  maxAlternatives = 0;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onspeechstart: (() => void) | null = null;
  started = false;
  aborted = false;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    this.started = true;
  }
  stop() {}
  abort() {
    this.aborted = true;
  }
  say(text: string) {
    this.onspeechstart?.();
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
    this.onend?.();
  }
}

const handlers = (): SttHandlers & { results: string[]; errors: string[]; activity: number } => {
  const h = {
    results: [] as string[],
    errors: [] as string[],
    activity: 0,
    onResult: (t: string) => h.results.push(t),
    onActivity: () => {
      h.activity += 1;
    },
    onLevel: () => undefined,
    onError: (k: string) => h.errors.push(k),
  };
  return h;
};

describe('webSpeechStt', () => {
  it('listens one turn in Peruvian Spanish and delivers the final text', () => {
    const stt = webSpeechStt('es-PE', FakeRecognition as never);
    const h = handlers();
    stt.start(h);
    const rec = FakeRecognition.last as FakeRecognition;
    expect(rec.lang).toBe('es-PE');
    expect(rec.continuous).toBe(false);
    rec.say('pintar la sala');
    expect(h.results).toEqual(['pintar la sala']);
    expect(h.activity).toBeGreaterThan(0);
  });

  it('treats "no-speech" as silence, not as an error', () => {
    const stt = webSpeechStt('es-PE', FakeRecognition as never);
    const h = handlers();
    stt.start(h);
    FakeRecognition.last?.onerror?.({ error: 'no-speech' });
    FakeRecognition.last?.onend?.();
    expect(h.errors).toEqual([]);
    expect(h.results).toEqual([]);
  });

  it('reports a refused permission so the conversation can switch to text', () => {
    const stt = webSpeechStt('es-PE', FakeRecognition as never);
    const h = handlers();
    stt.start(h);
    FakeRecognition.last?.onerror?.({ error: 'not-allowed' });
    expect(h.errors).toEqual(['not_allowed']);
  });

  it('stop() discards anything that arrives later', () => {
    const stt = webSpeechStt('es-PE', FakeRecognition as never);
    const h = handlers();
    stt.start(h);
    const rec = FakeRecognition.last as FakeRecognition;
    stt.stop();
    expect(rec.aborted).toBe(true);
    rec.say('tarde');
    expect(h.results).toEqual([]);
  });

  it('is unavailable without a recognizer', () => {
    const stt = webSpeechStt('es-PE', undefined);
    expect(stt.available).toBe(false);
    const h = handlers();
    stt.start(h);
    expect(h.errors).toEqual(['unavailable']);
  });
});

describe('synthesisTts', () => {
  class FakeUtterance {
    lang = '';
    rate = 1;
    voice: unknown = null;
    onend: (() => void) | null = null;
    onerror: ((e: { error?: string }) => void) | null = null;
    constructor(readonly text: string) {}
  }
  const fakeSynth = () => {
    const queue: FakeUtterance[] = [];
    return {
      queue,
      speak: (u: unknown) => queue.push(u as FakeUtterance),
      cancel: vi.fn(),
      getVoices: () => [
        { lang: 'en-US', name: 'en' },
        { lang: 'es-ES', name: 'es-es' },
        { lang: 'es-419', name: 'latam' },
      ],
    };
  };

  it('completed is true only when the line played to the end', async () => {
    const synth = fakeSynth();
    const tts = synthesisTts('es-PE', synth, FakeUtterance as never);
    const p = tts.speak('Te voy a escuchar');
    synth.queue[0]?.onend?.();
    expect(await p).toEqual({ completed: true });
  });

  it('a cancelled line resolves as not completed', async () => {
    const synth = fakeSynth();
    const tts = synthesisTts('es-PE', synth, FakeUtterance as never);
    const p = tts.speak('Te voy a escuchar');
    tts.cancel();
    expect(await p).toEqual({ completed: false });
  });

  it('a voice error resolves as not completed', async () => {
    const synth = fakeSynth();
    const tts = synthesisTts('es-PE', synth, FakeUtterance as never);
    const p = tts.speak('hola');
    synth.queue[0]?.onerror?.({ error: 'interrupted' });
    expect(await p).toEqual({ completed: false });
  });

  it('prefers Peruvian, then Latin American Spanish', () => {
    expect(pickVoice([{ lang: 'es-ES' }, { lang: 'es-419' }, { lang: 'es-PE' }], 'es-PE')?.lang).toBe('es-PE');
    expect(pickVoice([{ lang: 'es-ES' }, { lang: 'es-419' }], 'es-PE')?.lang).toBe('es-419');
    expect(pickVoice([{ lang: 'es-ES' }], 'es-PE')?.lang).toBe('es-ES');
    expect(pickVoice([{ lang: 'en-US' }], 'es-PE')).toBeUndefined();
  });

  it('reads slowly enough for amounts and dates', async () => {
    const synth = fakeSynth();
    void synthesisTts('es-PE', synth, FakeUtterance as never).speak('S/ 800.00');
    expect(synth.queue[0]?.rate).toBeLessThan(1);
    expect(synth.queue[0]?.lang).toBe('es-PE');
  });

  it('is unavailable without speechSynthesis, and the silent voice counts every line as shown', async () => {
    expect(synthesisTts('es-PE', undefined, undefined).available).toBe(false);
    expect(silentTts().available).toBe(false);
    expect(await silentTts().speak('x')).toEqual({ completed: true });
  });
});

describe('scriptedStt', () => {
  it('plays back answers in order and stays silent when they run out', async () => {
    const stt = scriptedStt(['uno']);
    const h = handlers();
    stt.start(h);
    await new Promise((r) => setTimeout(r, 5));
    stt.start(h);
    await new Promise((r) => setTimeout(r, 5));
    expect(h.results).toEqual(['uno']);
    expect(stt.started).toBe(2);
  });
});
