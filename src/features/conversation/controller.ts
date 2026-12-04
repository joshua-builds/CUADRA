/**
 * Runs the conversation: feeds events to the machine and carries out its effects through
 * the adapters.
 *
 * Owner: [R]. The machine decides, this file only executes. Nothing here logs: no
 * transcript, amount, note or audio ever reaches the console or analytics
 * (security-privacy.md, SEG-5).
 */
import type { SpeechToText, TextToSpeech, Microphone } from './adapters';
import type { ConversationEngine } from './engine';
import { initialState, step, type ConversationEvent, type ConversationState, type Effect } from './machine';
import { renderLines, type Translate } from './script';
import type { ConsentChannel, MissingField, Note } from './types';

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface ConversationDeps {
  stt: SpeechToText;
  tts: TextToSpeech;
  mic: Microphone;
  engine: ConversationEngine;
  /** Stores consent. Must resolve only once it is saved. */
  recordConsent(input: { channel: ConsentChannel; heard: boolean }): Promise<void>;
  t: Translate;
  /** Language of the words on screen and of dates in words. Defaults to Spanish. */
  locale?: 'es' | 'en';
  timers?: Timers;
  /** First quiet spell, then the second one. Starting values to calibrate (spec S3). */
  silenceMs?: readonly [number, number];
  /** How long the engine may take before the conversation falls back to text. */
  engineTimeoutMs?: number;
  /** Called when the person confirmed the summary. */
  onDraft?(draft: { notes: Readonly<Record<string, Note>>; missing: readonly MissingField[]; unverified: boolean }): void;
  /** Short sound or vibration when the microphone opens or closes. Optional. */
  onCue?(cue: 'listening' | 'heard'): void;
}

export interface Conversation {
  getState(): ConversationState;
  /** The words on screen, identical to the words spoken. */
  getCaption(): string[];
  subscribe(listener: (state: ConversationState) => void): () => void;
  /** 0 to 1, for the voice wave. Separate from state so the screen does not re-render 10 times a second. */
  subscribeLevel(listener: (level: number) => void): () => void;
  send(event: ConversationEvent): void;
  /** Stops every timer, the microphone and the voice. */
  dispose(): void;
}

const realTimers: Timers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
};

export function createConversation(deps: ConversationDeps, from: ConversationState = initialState): Conversation {
  const timers = deps.timers ?? realTimers;
  const [firstQuiet, secondQuiet] = deps.silenceMs ?? [6000, 6000];
  const engineTimeout = deps.engineTimeoutMs ?? 15000;

  let state = from;
  let disposed = false;
  let silenceTimer: unknown = null;
  /** Each spoken line gets a number, so a late "speech ended" from a cancelled line is ignored. */
  let speechSeq = 0;
  let processSeq = 0;
  const listeners = new Set<(s: ConversationState) => void>();
  const levelListeners = new Set<(level: number) => void>();

  const emitLevel = (level: number) => {
    for (const l of levelListeners) l(level);
  };

  const clearSilence = () => {
    if (silenceTimer !== null) timers.clearTimeout(silenceTimer);
    silenceTimer = null;
  };

  function send(event: ConversationEvent): void {
    if (disposed) return;
    const next = step(state, event);
    state = next.state;
    for (const l of listeners) l(state);
    for (const effect of next.effects) run(effect);
  }

  function run(effect: Effect): void {
    switch (effect.type) {
      case 'say': {
        const seq = ++speechSeq;
        const text = renderLines(effect.lines, deps.t, deps.locale ?? 'es').join(' ');
        void deps.tts.speak(text).then(({ completed }) => {
          if (seq === speechSeq) send({ type: 'SPEECH_DONE', completed });
        });
        return;
      }
      case 'stopSpeaking':
        speechSeq++;
        deps.tts.cancel();
        return;
      case 'recordConsent':
        deps.recordConsent({ channel: effect.channel, heard: effect.heard }).then(
          () => send({ type: 'CONSENT_SAVED' }),
          () => send({ type: 'CONSENT_FAILED' }),
        );
        return;
      case 'requestMic':
        if (!deps.stt.available) {
          send({ type: 'STT_UNAVAILABLE' });
          return;
        }
        void deps.mic.request().then((answer) => {
          if (answer === 'granted') send({ type: 'MIC_GRANTED' });
          else if (answer === 'denied') send({ type: 'MIC_DENIED' });
          else send({ type: 'STT_UNAVAILABLE' });
        });
        return;
      case 'startListening':
        deps.stt.start({
          onResult: (text) => send({ type: 'TRANSCRIPT', text }),
          onActivity: () => send({ type: 'VOICE_ACTIVITY' }),
          onLevel: emitLevel,
          onError: (kind) => send(kind === 'not_allowed' ? { type: 'MIC_DENIED' } : { type: 'STT_ERROR' }),
        });
        return;
      case 'stopListening':
        deps.stt.stop();
        emitLevel(0);
        return;
      case 'startSilenceTimer':
        clearSilence();
        silenceTimer = timers.setTimeout(() => {
          silenceTimer = null;
          send({ type: 'SILENCE_TIMEOUT' });
        }, effect.strike === 0 ? firstQuiet : secondQuiet);
        return;
      case 'clearSilenceTimer':
        clearSilence();
        return;
      case 'cue':
        deps.onCue?.(effect.cue);
        return;
      case 'process': {
        const seq = ++processSeq;
        let settled = false;
        const timeout = timers.setTimeout(() => {
          if (settled || seq !== processSeq) return;
          settled = true;
          send({ type: 'ENGINE_FAILED' });
        }, engineTimeout);
        deps.engine
          .turn({ utterance: effect.utterance, notes: state.notes, questionsAsked: state.questionsAsked })
          .then(
            (turn) => {
              if (settled || seq !== processSeq) return;
              settled = true;
              timers.clearTimeout(timeout);
              send({ type: 'ENGINE_RESULT', turn });
            },
            () => {
              if (settled || seq !== processSeq) return;
              settled = true;
              timers.clearTimeout(timeout);
              send({ type: 'ENGINE_FAILED' });
            },
          );
        return;
      }
      case 'draftReady':
        deps.onDraft?.({ notes: effect.notes, missing: effect.missing, unverified: effect.unverified });
        return;
    }
  }

  return {
    getState: () => state,
    getCaption: () => renderLines(state.caption, deps.t, deps.locale ?? 'es'),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    subscribeLevel(listener) {
      levelListeners.add(listener);
      return () => levelListeners.delete(listener);
    },
    send,
    dispose() {
      disposed = true;
      clearSilence();
      deps.stt.stop();
      deps.tts.cancel();
      listeners.clear();
      levelListeners.clear();
    },
  };
}
