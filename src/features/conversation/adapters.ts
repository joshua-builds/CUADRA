/**
 * Swappable adapters for voice in and voice out.
 *
 * Owner: [R]. The conversation never touches a browser API directly. It talks to these
 * interfaces, so the same machine runs with the browser's voice, with a recorder plus an AI
 * transcriber, or with scripted fakes in tests and in development.
 *
 * Audio only. No adapter here ever asks for the camera.
 *
 * Open decision D4 (docs/discovery/06): which engine turns speech into text.
 *   - `webSpeechStt` uses the browser's recognition. In Chrome the audio goes to the
 *     browser vendor's servers. It is the only option that works today.
 *   - `recorderStt` records with MediaRecorder and hands the audio to a `transcribe`
 *     function, meant for Gemini through Firebase AI Logic (spec motor-preguntas, not built).
 * Either way the audio leaves the device before any redaction can happen. The spoken notice
 * says so.
 */

export interface SttHandlers {
  /** Final text of one turn. An empty string means nothing was understood. */
  onResult(text: string): void;
  /** The person is making sound. Used to restart the silence timer. */
  onActivity(): void;
  /** 0 to 1, for the voice level wave. */
  onLevel(level: number): void;
  onError(kind: 'not_allowed' | 'unavailable' | 'failed'): void;
}

export interface SpeechToText {
  readonly available: boolean;
  start(handlers: SttHandlers): void;
  stop(): void;
}

export interface TextToSpeech {
  readonly available: boolean;
  /** Resolves when speech ends. `completed` is false when it was cut off. */
  speak(text: string): Promise<{ completed: boolean }>;
  cancel(): void;
}

export interface Microphone {
  /** Asks for the microphone, audio only. */
  request(): Promise<'granted' | 'denied' | 'unavailable'>;
}

/** The only constraints ever passed to getUserMedia in this product. */
export const AUDIO_ONLY: MediaStreamConstraints = Object.freeze({ audio: true, video: false });

// ---------------------------------------------------------------- microphone

interface MediaDevicesLike {
  getUserMedia(constraints: MediaStreamConstraints): Promise<{ getTracks(): Array<{ stop(): void }> }>;
}

/**
 * Asks once and releases the tracks right away. The recognizer opens its own stream; this
 * call only makes the permission prompt appear at the right moment, after consent.
 */
export function browserMicrophone(devices: MediaDevicesLike | undefined = globalThis.navigator?.mediaDevices): Microphone {
  return {
    async request() {
      if (!devices?.getUserMedia) return 'unavailable';
      try {
        const stream = await devices.getUserMedia(AUDIO_ONLY);
        for (const track of stream.getTracks()) track.stop();
        return 'granted';
      } catch (error) {
        const name = (error as { name?: string }).name;
        return name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable';
      }
    },
  };
}

// ---------------------------------------------------------------- speech to text

interface RecognitionResultLike {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}
interface RecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<RecognitionResultLike>;
}
interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => RecognitionLike;

function recognitionCtor(): RecognitionCtor | undefined {
  const g = globalThis as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

/**
 * The browser's speech recognition, one turn at a time. Peruvian Spanish by default.
 * See D4 above: the audio leaves the device.
 */
export function webSpeechStt(lang = 'es-PE', Ctor: RecognitionCtor | undefined = recognitionCtor()): SpeechToText {
  let active: RecognitionLike | null = null;
  return {
    available: Ctor !== undefined,
    start(h) {
      if (!Ctor) {
        h.onError('unavailable');
        return;
      }
      const rec = new Ctor();
      active = rec;
      rec.lang = lang;
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      let finalText = '';
      let delivered = false;
      const deliver = () => {
        if (delivered) return;
        delivered = true;
        h.onLevel(0);
        h.onResult(finalText.trim());
      };
      rec.onspeechstart = () => h.onActivity();
      rec.onresult = (e) => {
        h.onActivity();
        h.onLevel(0.6);
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r?.isFinal) finalText += ` ${r[0].transcript}`;
        }
      };
      rec.onerror = (e) => {
        if (delivered) return;
        // "no-speech" is silence, which the machine handles with its own timer.
        if (e.error === 'no-speech' || e.error === 'aborted') return;
        delivered = true;
        h.onLevel(0);
        h.onError(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'not_allowed' : 'failed');
      };
      rec.onend = () => {
        if (active === rec) active = null;
        // Ended without words: the silence timer decides what to do, not this adapter.
        if (finalText.trim().length > 0) deliver();
      };
      rec.start();
    },
    stop() {
      const rec = active;
      active = null;
      if (rec) {
        rec.onresult = null;
        rec.onend = null;
        rec.onerror = null;
        rec.abort();
      }
    },
  };
}

export interface RecorderOptions {
  /** Sends the audio to the transcriber (Gemini through Firebase AI Logic) and returns text. */
  transcribe(audio: Blob): Promise<string>;
  /** Hard ceiling per turn. The machine's silence timer usually stops earlier. */
  maxSeconds?: number;
  /** Quiet time after speech that ends the turn. */
  endOfSpeechMs?: number;
}

/**
 * Records one turn with MediaRecorder, measures the level for the wave, ends the turn after
 * a short quiet spell, and hands the audio to `transcribe`. Audio only.
 */
export function recorderStt(options: RecorderOptions): SpeechToText {
  const g = globalThis as unknown as {
    MediaRecorder?: typeof MediaRecorder;
    AudioContext?: typeof AudioContext;
    navigator?: Navigator;
  };
  const available = Boolean(g.MediaRecorder && g.navigator?.mediaDevices?.getUserMedia);
  const maxMs = (options.maxSeconds ?? 30) * 1000;
  const quietMs = options.endOfSpeechMs ?? 1500;
  let stopCurrent: (() => void) | null = null;

  return {
    available,
    start(h) {
      if (!available || !g.MediaRecorder || !g.navigator) {
        h.onError('unavailable');
        return;
      }
      let cancelled = false;
      stopCurrent = () => {
        cancelled = true;
      };
      void (async () => {
        let stream: MediaStream;
        try {
          stream = await g.navigator!.mediaDevices.getUserMedia(AUDIO_ONLY);
        } catch (error) {
          h.onError((error as { name?: string }).name === 'NotAllowedError' ? 'not_allowed' : 'unavailable');
          return;
        }
        const recorder = new g.MediaRecorder!(stream);
        const chunks: Blob[] = [];
        const ctx = g.AudioContext ? new g.AudioContext() : null;
        const analyser = ctx?.createAnalyser();
        if (ctx && analyser) ctx.createMediaStreamSource(stream).connect(analyser);
        const buffer = analyser ? new Uint8Array(analyser.fftSize) : null;
        let heardSpeech = false;
        let lastLoud = Date.now();
        const started = Date.now();

        const finish = () => {
          clearInterval(meter);
          if (recorder.state !== 'inactive') recorder.stop();
        };
        stopCurrent = () => {
          cancelled = true;
          finish();
        };
        const meter = setInterval(() => {
          if (analyser && buffer) {
            analyser.getByteTimeDomainData(buffer);
            let sum = 0;
            for (const b of buffer) sum += ((b - 128) / 128) ** 2;
            const level = Math.min(1, Math.sqrt(sum / buffer.length) * 4);
            h.onLevel(level);
            if (level > 0.08) {
              heardSpeech = true;
              lastLoud = Date.now();
              h.onActivity();
            }
          }
          const now = Date.now();
          if (now - started > maxMs || (heardSpeech && now - lastLoud > quietMs)) finish();
        }, 100);

        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = async () => {
          for (const track of stream.getTracks()) track.stop();
          void ctx?.close();
          h.onLevel(0);
          if (cancelled || !heardSpeech) return;
          try {
            h.onResult((await options.transcribe(new Blob(chunks, { type: recorder.mimeType }))).trim());
          } catch {
            h.onError('failed');
          }
        };
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        recorder.start();
      })();
    },
    stop() {
      stopCurrent?.();
      stopCurrent = null;
    },
  };
}

/** Plays back a fixed list of answers. For tests and for development without a microphone. */
export function scriptedStt(answers: readonly string[]): SpeechToText & { readonly started: number } {
  let i = 0;
  let started = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    available: true,
    get started() {
      return started;
    },
    start(h) {
      started += 1;
      const answer = answers[i++];
      if (answer === undefined) return; // silence: the machine's timer takes over
      timer = setTimeout(() => {
        h.onActivity();
        h.onResult(answer);
      }, 0);
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

// ---------------------------------------------------------------- text to speech

interface SynthLike {
  speak(u: unknown): void;
  cancel(): void;
  getVoices(): Array<{ lang: string; name: string }>;
}
interface UtteranceLike {
  lang: string;
  rate: number;
  voice: unknown;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
}

/** Peruvian Spanish if the phone has it, then Latin American, then any Spanish. */
export function pickVoice<T extends { lang: string }>(voices: readonly T[], lang: string): T | undefined {
  const base = lang.split('-')[0] ?? lang;
  return (
    voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ??
    voices.find((v) => v.lang.toLowerCase() === `${base}-419`) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(`${base}-`)) ??
    voices.find((v) => v.lang.toLowerCase() === base)
  );
}

/**
 * The phone's own voice. No network cost. `completed` is true only when the line played to
 * the end, which is what consent depends on.
 */
export function synthesisTts(
  lang = 'es-PE',
  synth: SynthLike | undefined = (globalThis as unknown as { speechSynthesis?: SynthLike }).speechSynthesis,
  Utter: (new (text: string) => UtteranceLike) | undefined = (globalThis as unknown as {
    SpeechSynthesisUtterance?: new (text: string) => UtteranceLike;
  }).SpeechSynthesisUtterance,
): TextToSpeech {
  let finishCurrent: ((completed: boolean) => void) | null = null;
  return {
    available: synth !== undefined && Utter !== undefined,
    speak(text) {
      if (!synth || !Utter) return Promise.resolve({ completed: true });
      finishCurrent?.(false);
      synth.cancel();
      return new Promise((resolve) => {
        const u = new Utter(text);
        u.lang = lang;
        // Slightly slower than default: amounts and dates need to land.
        u.rate = 0.95;
        u.voice = pickVoice(synth.getVoices(), lang) ?? null;
        let settled = false;
        const finish = (completed: boolean) => {
          if (settled) return;
          settled = true;
          finishCurrent = null;
          resolve({ completed });
        };
        finishCurrent = finish;
        u.onend = () => finish(true);
        u.onerror = () => finish(false);
        synth.speak(u);
      });
    },
    cancel() {
      finishCurrent?.(false);
      synth?.cancel();
    },
  };
}

/** No voice. Every line counts as delivered on screen. */
export function silentTts(): TextToSpeech {
  return { available: false, speak: () => Promise.resolve({ completed: true }), cancel: () => undefined };
}

/** Records what would have been said. For tests. */
export function recordingTts(opts: { interruptFirst?: boolean } = {}): TextToSpeech & { readonly spoken: string[] } {
  const spoken: string[] = [];
  let first = true;
  return {
    available: true,
    spoken,
    speak(text) {
      spoken.push(text);
      const completed = !(opts.interruptFirst && first);
      first = false;
      return Promise.resolve({ completed });
    },
    cancel: () => undefined,
  };
}
