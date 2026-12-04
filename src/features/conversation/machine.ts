/**
 * The "Habla con Cuadrito" conversation as a pure state machine.
 *
 * Owner: [R]. Spec: .kiro/specs/cuadrito-voz/ (VOZ-1 to VOZ-10).
 *
 * `step(state, event)` returns the next state and a list of effects. It does no I/O, starts
 * no timer and touches no browser API, so every rule below is tested without a microphone.
 * The controller (controller.ts) runs the effects through swappable adapters.
 *
 * Rules enforced here, whatever the engine or the device does:
 *   - Nothing is requested before the first tap. The tap starts the spoken notice.
 *   - Consent is recorded only after the notice played to the end, and the microphone is
 *     requested only after consent was saved. Never the camera.
 *   - Cuadrito says "habla ahora" every time it opens the microphone, and says when it
 *     stopped listening.
 *   - One quiet spell: one calm re-ask. A second: offer to type or repeat.
 *   - "no, eran 800" updates the value and Cuadrito reads it back for confirmation.
 *   - At most MAX_QUESTIONS questions, never two in a row without giving something back,
 *     never about a field already written down.
 *   - Only notes anchored in the person's words are kept.
 *   - A denied microphone, a browser without speech, or a failed AI never lose the
 *     conversation: it continues as text.
 */
import { keepAnchored } from './anchoring';
import { MAX_QUESTIONS, type EngineTurn } from './engine';
import { isRepeatRequest, parseAmount, readCorrection, readYesNo } from './parse';
import type {
  ConsentChannel,
  InputChannel,
  MissingField,
  Mode,
  Note,
  Question,
  QuickReply,
  Stage,
  TextReason,
  Utterance,
} from './types';

export interface ConversationState {
  mode: Mode;
  stage: Stage;
  /** Where to go when Cuadrito stops talking. */
  after: 'listen' | 'paused' | 'idle' | null;
  input: InputChannel;
  textReason: TextReason | null;
  /** What Cuadrito is saying or last said. The screen shows exactly these lines. */
  caption: readonly Utterance[];
  notes: Readonly<Record<string, Note>>;
  missing: readonly MissingField[];
  /** Order in which fields were written down, so a correction knows the last one. */
  noteOrder: readonly string[];
  questionsAsked: number;
  lastQuestion: Question | null;
  silenceStrikes: number;
  /** A value read back and waiting for "sí" or "no". */
  pending: Note | null;
  consent: { channel: ConsentChannel; heard: boolean } | null;
  micGranted: boolean;
  /** What the person said last, kept only in memory to anchor the engine's notes. */
  lastUtterance: string;
  /** Notes the engine produced that were not in the person's words. Counted, not kept. */
  droppedNotes: number;
  /** The AI failed: the draft is built by hand and marked "no verificado". */
  unverified: boolean;
  quickReplies: readonly QuickReply[];
}

export type ConversationEvent =
  | { type: 'TAP_START'; ttsAvailable: boolean }
  | { type: 'NOTICE_ACK_TEXT' }
  | { type: 'SPEECH_DONE'; completed: boolean }
  | { type: 'CONSENT_SAVED' }
  | { type: 'CONSENT_FAILED' }
  | { type: 'MIC_GRANTED' }
  | { type: 'MIC_DENIED' }
  | { type: 'STT_UNAVAILABLE' }
  | { type: 'STT_ERROR' }
  | { type: 'VOICE_ACTIVITY' }
  | { type: 'TRANSCRIPT'; text: string }
  | { type: 'TEXT_ANSWER'; text: string }
  | { type: 'QUICK_REPLY'; answer: string }
  | { type: 'SILENCE_TIMEOUT' }
  | { type: 'CHOOSE_TYPE' }
  | { type: 'CHOOSE_REPEAT' }
  | { type: 'CHOOSE_VOICE' }
  | { type: 'REPEAT_NOTES' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'ENGINE_RESULT'; turn: EngineTurn }
  | { type: 'ENGINE_FAILED' };

export type Effect =
  | { type: 'say'; lines: readonly Utterance[] }
  | { type: 'stopSpeaking' }
  | { type: 'recordConsent'; channel: ConsentChannel; heard: boolean }
  | { type: 'requestMic' }
  | { type: 'startListening' }
  | { type: 'stopListening' }
  | { type: 'startSilenceTimer'; strike: number }
  | { type: 'clearSilenceTimer' }
  | { type: 'cue'; cue: 'listening' | 'heard' }
  | { type: 'process'; utterance: string }
  | { type: 'draftReady'; notes: Readonly<Record<string, Note>>; missing: readonly MissingField[]; unverified: boolean };

export interface Step {
  state: ConversationState;
  effects: Effect[];
}

const YES_NO: readonly QuickReply[] = [
  { labelKey: 'cuadrito.answer.yes', answer: 'sí' },
  { labelKey: 'cuadrito.answer.no', answer: 'no' },
];

export const initialState: ConversationState = {
  mode: 'welcome',
  stage: 'intro',
  after: null,
  input: 'voice',
  textReason: null,
  caption: [],
  notes: {},
  missing: [],
  noteOrder: [],
  questionsAsked: 0,
  lastQuestion: null,
  silenceStrikes: 0,
  pending: null,
  consent: null,
  micGranted: false,
  lastUtterance: '',
  droppedNotes: 0,
  unverified: false,
  quickReplies: [],
};

const L = (key: string, extra: Omit<Utterance, 'key'> = {}): Utterance => ({ key, ...extra });

const OPENING = L('cuadrito.ask.what');
const SPEAK_NOW = L('cuadrito.speakNow');

// ---------------------------------------------------------------- helpers

/** Cuadrito talks, then goes to `after`. Listening lines always end with "habla ahora". */
function say(
  state: ConversationState,
  lines: Utterance[],
  after: 'listen' | 'paused' | 'idle',
  extra: Partial<ConversationState> = {},
): Step {
  const spoken = after === 'listen' && state.input === 'voice' ? [...lines, SPEAK_NOW] : lines;
  return {
    state: { ...state, ...extra, mode: 'speaking', after, caption: spoken },
    effects: [{ type: 'say', lines: spoken }],
  };
}

function toText(state: ConversationState, reason: TextReason, lines: Utterance[]): Step {
  const next: ConversationState = { ...state, input: 'text', textReason: reason };
  const step = say(next, lines, 'listen');
  return { state: step.state, effects: [{ type: 'stopListening' }, { type: 'clearSilenceTimer' }, ...step.effects] };
}

function withNote(state: ConversationState, note: Note): Pick<ConversationState, 'notes' | 'noteOrder' | 'missing'> {
  return {
    notes: { ...state.notes, [note.field]: note },
    noteOrder: [...state.noteOrder.filter((f) => f !== note.field), note.field],
    missing: state.missing.filter((m) => m.field !== note.field),
  };
}

function notesSoFar(state: ConversationState): Utterance {
  const list = state.noteOrder.map((f) => state.notes[f]).filter((n): n is Note => n !== undefined);
  return list.length === 0 ? L('cuadrito.nothingNoted') : L('cuadrito.notedSoFar', { notes: list });
}

function summaryLines(state: ConversationState): Utterance[] {
  const lines: Utterance[] = [L('cuadrito.summary.intro')];
  for (const field of state.noteOrder) {
    const note = state.notes[field];
    if (note) lines.push(L('cuadrito.summary.line', { note }));
  }
  for (const m of state.missing) {
    if (!state.notes[m.field]) lines.push(L('cuadrito.summary.missing', { vars: { labelKey: m.labelKey } }));
  }
  lines.push(L('cuadrito.summary.ask'));
  return lines;
}

function toSummary(state: ConversationState, before: Utterance[] = []): Step {
  const next = { ...state, stage: 'summary' as Stage, pending: null, quickReplies: YES_NO };
  return say(next, [...before, ...summaryLines(next)], 'listen');
}

/** Reads a corrected value from the person's words, for the field that was written down last. */
function correctionNote(state: ConversationState, rest: string): Note | null {
  const amount = parseAmount(rest);
  const order = [...state.noteOrder].reverse();
  // An amount corrects the money written down most recently. Anything else corrects the
  // last field written down.
  const lastMoney = order.map((f) => state.notes[f]).find((n) => n?.value.kind === 'money');
  const lastField = order[0];
  const target = (amount ? lastMoney : undefined) ?? (lastField ? state.notes[lastField] : undefined);
  if (!target) return null;
  if (target.value.kind === 'money') {
    if (!amount) return null;
    return {
      ...target,
      value: { kind: 'money', minorUnits: amount.minorUnits, currency: amount.currency },
      quote: rest,
      approximate: amount.approximate,
      needsConfirmation: false,
    };
  }
  if (target.value.kind === 'quantity') {
    const n = /(\d+(?:[.,]\d+)?)/.exec(rest);
    if (!n) return null;
    return { ...target, value: { ...target.value, amount: Number((n[1] as string).replace(',', '.')) }, quote: rest };
  }
  if (target.value.kind === 'text') {
    return { ...target, value: { kind: 'text', text: rest }, quote: rest };
  }
  return null;
}

function askPending(state: ConversationState, note: Note, key: string, before: Utterance[] = []): Step {
  return say(
    { ...state, stage: state.stage === 'summary' ? 'summary' : 'confirming', pending: note, quickReplies: YES_NO },
    [...before, L(key, { note })],
    'listen',
  );
}

/** Everything the person says or types goes through here. */
function handleAnswer(state: ConversationState, raw: string): Step {
  const text = raw.trim();
  // An empty result counts as silence and keeps the count of quiet spells.
  if (text.length === 0) return silence(state);
  const base: ConversationState = { ...state, lastUtterance: text, silenceStrikes: 0, quickReplies: [] };

  // 1. A value read back is waiting for "sí" or "no".
  if (state.pending) {
    const yn = readYesNo(text);
    const correction = readCorrection(text);
    if (yn === 'yes') {
      const next = { ...base, ...withNote(base, state.pending), pending: null };
      if (state.stage === 'summary') return toSummary(next, [L('cuadrito.correction.kept')]);
      return continueAfterNotes(next, [L('cuadrito.correction.kept')]);
    }
    if (yn === 'no' && correction === null) {
      return say({ ...base, quickReplies: [] }, [L('cuadrito.correction.sayAgain')], 'listen');
    }
    const fixed = correctionNote(state, correction ?? text);
    if (fixed) return askPending(base, fixed, 'cuadrito.correction.confirm');
    return say(base, [L('cuadrito.correction.sayAgain')], 'listen');
  }

  // 2. "repite", "¿qué anotaste?"
  if (isRepeatRequest(text)) {
    return say(base, [notesSoFar(base), ...(base.lastQuestion && base.stage === 'asking' ? [L(base.lastQuestion.key)] : [])], 'listen');
  }

  // 3. In the summary: confirm, or correct.
  if (state.stage === 'summary') {
    const yn = readYesNo(text);
    const correction = readCorrection(text);
    if (yn === 'yes' && correction === null) {
      const done = { ...base, stage: 'done' as Stage, quickReplies: [] };
      const step = say(done, [L('cuadrito.done')], 'idle');
      return {
        state: step.state,
        effects: [...step.effects, { type: 'draftReady', notes: done.notes, missing: done.missing, unverified: done.unverified }],
      };
    }
    if (correction !== null) {
      const fixed = correctionNote(base, correction);
      if (fixed) return askPending(base, fixed, 'cuadrito.correction.confirm');
    }
    // Anything else in the summary is new information: let the engine read it.
  }

  // 4. "no, eran 800" during the questions.
  const correction = state.noteOrder.length > 0 ? readCorrection(text) : null;
  if (correction !== null) {
    const fixed = correctionNote(base, correction);
    if (fixed) return askPending(base, fixed, 'cuadrito.correction.confirm');
  }

  // 5. Everything else goes to the engine.
  return {
    state: { ...base, mode: 'processing', caption: [] },
    effects: [{ type: 'process', utterance: text }],
  };
}

/** After notes were added: ask the next question, or go to the summary. */
function continueAfterNotes(state: ConversationState, echo: Utterance[]): Step {
  const q = state.lastQuestion;
  // The pending question is still open if its field is not written down yet.
  if (state.stage !== 'summary' && q && !state.notes[q.field] && state.questionsAsked <= MAX_QUESTIONS) {
    return say({ ...state, stage: 'asking', quickReplies: q.quickReplies }, [...echo, L(q.key)], 'listen');
  }
  return toSummary(state, echo);
}

function onEngine(state: ConversationState, turn: EngineTurn): Step {
  const { kept, dropped } = keepAnchored(turn.noted, state.lastUtterance);
  const base: ConversationState = {
    ...state,
    droppedNotes: state.droppedNotes + dropped.length,
    missing: turn.missing.filter((m) => !state.notes[m.field]),
  };

  if (turn.outcome === 'forbidden' || turn.outcome === 'unsupported') {
    const key = turn.outcome === 'forbidden' ? 'cuadrito.reject.forbidden' : 'cuadrito.reject.unsupported';
    // Nothing from a rejected sentence is kept.
    return say({ ...base, stage: 'rejected', quickReplies: [] }, [L(key)], 'idle');
  }

  // Slang amounts ("800 lucas") are read back before they are kept.
  const toConfirm = kept.find((n) => n.needsConfirmation);
  const plain = kept.filter((n) => n !== toConfirm);
  let next = base;
  for (const note of plain) next = { ...next, ...withNote(next, note) };

  const echo: Utterance[] = plain.length > 0 ? [L('cuadrito.noted', { notes: plain })] : [];

  if (toConfirm) {
    return askPending(next, toConfirm, 'cuadrito.confirmValue', echo);
  }

  const question = turn.question;
  const canAsk =
    question !== null &&
    next.questionsAsked < MAX_QUESTIONS &&
    !next.notes[question.field] &&
    next.stage !== 'summary';

  if (!canAsk) return toSummary(next, echo);

  // Every question follows the person's answer, which was itself a reply to a question.
  // So a question is always preceded by something useful: what was just written down, or
  // everything written so far. With nothing written at all, the same question is asked
  // again instead of a new one, and it does not count.
  if (echo.length === 0 && next.noteOrder.length === 0) {
    const again = next.lastQuestion ? L(next.lastQuestion.key) : OPENING;
    return say({ ...next, quickReplies: next.lastQuestion?.quickReplies ?? [] }, [L('cuadrito.didntCatch'), again], 'listen');
  }
  const lead = echo.length > 0 ? echo : [notesSoFar(next)];

  return say(
    {
      ...next,
      stage: 'asking',
      questionsAsked: next.questionsAsked + 1,
      lastQuestion: question,
      quickReplies: question.quickReplies,
    },
    [...lead, L(question.key)],
    'listen',
  );
}

function silence(state: ConversationState): Step {
  if (state.silenceStrikes === 0) {
    const again = state.pending
      ? L(state.stage === 'summary' ? 'cuadrito.summary.ask' : 'cuadrito.correction.confirm', { note: state.pending })
      : state.lastQuestion && state.stage === 'asking'
        ? L(state.lastQuestion.key)
        : state.stage === 'summary'
          ? L('cuadrito.summary.ask')
          : OPENING;
    const step = say({ ...state, silenceStrikes: 1 }, [L('cuadrito.silence.stillThere'), again], 'listen');
    return { state: step.state, effects: [{ type: 'stopListening' }, ...step.effects] };
  }
  // The screen offers two buttons here: type, or repeat the question.
  const step = say({ ...state, silenceStrikes: 2, quickReplies: [] }, [L('cuadrito.silence.offer')], 'paused');
  return { state: step.state, effects: [{ type: 'stopListening' }, ...step.effects] };
}

function currentPrompt(state: ConversationState): Utterance {
  if (state.pending) return L('cuadrito.correction.confirm', { note: state.pending });
  if (state.stage === 'summary') return L('cuadrito.summary.ask');
  if (state.lastQuestion) return L(state.lastQuestion.key);
  return OPENING;
}

// ---------------------------------------------------------------- step

export function step(state: ConversationState, event: ConversationEvent): Step {
  const same: Step = { state, effects: [] };
  if (state.stage === 'done' || state.stage === 'rejected') {
    // A finished conversation only reacts to its last line ending.
    if (event.type === 'SPEECH_DONE' && state.mode === 'speaking') {
      return { state: { ...state, mode: 'paused', after: null }, effects: [] };
    }
    return same;
  }

  switch (event.type) {
    case 'TAP_START': {
      if (state.mode !== 'welcome') return same;
      const notice = L('cuadrito.notice');
      if (!event.ttsAvailable) {
        // No voice on this device: the notice is shown as large text with one button.
        return { state: { ...state, mode: 'notice', caption: [notice], after: null }, effects: [] };
      }
      // The tap itself starts the voice. Browsers only allow speech after a gesture.
      return {
        state: { ...state, mode: 'notice', caption: [notice], after: null },
        effects: [{ type: 'say', lines: [notice] }],
      };
    }

    case 'NOTICE_ACK_TEXT': {
      if (state.mode !== 'notice' || state.consent) return same;
      return {
        state: { ...state, consent: { channel: 'text', heard: false } },
        effects: [{ type: 'recordConsent', channel: 'text', heard: false }],
      };
    }

    case 'SPEECH_DONE': {
      if (state.mode === 'notice') {
        if (state.consent) return same;
        if (!event.completed) {
          // Not heard to the end: no consent, no microphone. Back to the first screen.
          return { state: { ...state, mode: 'welcome', caption: [L('cuadrito.notice.interrupted')] }, effects: [] };
        }
        return {
          state: { ...state, consent: { channel: 'audio', heard: true } },
          effects: [{ type: 'recordConsent', channel: 'audio', heard: true }],
        };
      }
      if (state.mode !== 'speaking') return same;
      if (state.after === 'paused') return { state: { ...state, mode: 'paused', after: null }, effects: [] };
      if (state.after === 'idle') return { state: { ...state, mode: 'paused', after: null }, effects: [] };
      if (state.input === 'text') return { state: { ...state, mode: 'text', after: null }, effects: [] };
      return {
        state: { ...state, mode: 'listening', after: null },
        effects: [
          { type: 'cue', cue: 'listening' },
          { type: 'startListening' },
          { type: 'startSilenceTimer', strike: state.silenceStrikes },
        ],
      };
    }

    case 'CONSENT_SAVED': {
      if (!state.consent || state.mode !== 'notice') return same;
      // Only now, after consent is stored, is the microphone requested.
      return { state: { ...state, mode: 'processing', stage: 'asking', caption: [] }, effects: [{ type: 'requestMic' }] };
    }

    case 'CONSENT_FAILED':
      // Without stored consent nothing is captured. The person can try again.
      return { state: { ...state, consent: null, mode: 'welcome', caption: [L('cuadrito.consentFailed')] }, effects: [] };

    case 'MIC_GRANTED': {
      if (!state.consent) return same;
      return say({ ...state, micGranted: true, input: 'voice', textReason: null }, [L('cuadrito.greeting'), currentPrompt(state)], 'listen');
    }

    case 'MIC_DENIED':
      if (!state.consent) return same;
      return toText({ ...state, micGranted: false }, 'mic_denied', [
        L('cuadrito.textMode.micDenied'),
        L('cuadrito.textMode.intro'),
        currentPrompt(state),
      ]);

    case 'STT_UNAVAILABLE':
      if (!state.consent) return same;
      return toText(state, 'stt_unavailable', [
        L('cuadrito.textMode.unsupported'),
        L('cuadrito.textMode.intro'),
        currentPrompt(state),
      ]);

    case 'STT_ERROR':
      if (state.mode !== 'listening') return same;
      return toText(state, 'stt_error', [L('cuadrito.textMode.unsupported'), L('cuadrito.textMode.intro'), currentPrompt(state)]);

    case 'VOICE_ACTIVITY':
      if (state.mode !== 'listening') return same;
      return { state, effects: [{ type: 'startSilenceTimer', strike: state.silenceStrikes }] };

    case 'TRANSCRIPT': {
      if (state.mode !== 'listening') return same;
      const answered = handleAnswer(state, event.text);
      // Cuadrito says it stopped listening before doing anything else.
      return {
        state: answered.state,
        effects: [{ type: 'stopListening' }, { type: 'clearSilenceTimer' }, { type: 'cue', cue: 'heard' }, ...answered.effects],
      };
    }

    case 'TEXT_ANSWER':
      if (state.mode !== 'text') return same;
      return handleAnswer(state, event.text);

    case 'QUICK_REPLY': {
      if (state.mode !== 'text' && state.mode !== 'listening') return same;
      const answered = handleAnswer(state, event.answer);
      const stop: Effect[] = state.mode === 'listening' ? [{ type: 'stopListening' }, { type: 'clearSilenceTimer' }] : [];
      return { state: answered.state, effects: [...stop, ...answered.effects] };
    }

    case 'SILENCE_TIMEOUT':
      if (state.mode !== 'listening') return same;
      return silence(state);

    case 'CHOOSE_TYPE':
      if (state.mode !== 'paused' && state.mode !== 'listening' && state.mode !== 'speaking') return same;
      return {
        state: { ...state, mode: 'text', input: 'text', textReason: 'chosen', silenceStrikes: 0, caption: [currentPrompt(state)], after: null },
        effects: [{ type: 'stopSpeaking' }, { type: 'stopListening' }, { type: 'clearSilenceTimer' }],
      };

    case 'CHOOSE_REPEAT':
      if (state.mode !== 'paused') return same;
      return say({ ...state, silenceStrikes: 0 }, [currentPrompt(state)], 'listen');

    case 'CHOOSE_VOICE': {
      if (state.mode !== 'text') return same;
      if (!state.micGranted) {
        return { state: { ...state, input: 'voice', mode: 'processing' }, effects: [{ type: 'requestMic' }] };
      }
      return say({ ...state, input: 'voice', textReason: null }, [currentPrompt(state)], 'listen');
    }

    case 'REPEAT_NOTES': {
      if (state.mode === 'welcome' || state.mode === 'notice' || state.mode === 'processing') return same;
      const repeated = say(state, [notesSoFar(state), currentPrompt(state)], 'listen');
      return {
        state: repeated.state,
        effects: [{ type: 'stopSpeaking' }, { type: 'stopListening' }, { type: 'clearSilenceTimer' }, ...repeated.effects],
      };
    }

    case 'PAUSE':
      if (state.mode === 'welcome' || state.mode === 'notice' || state.mode === 'paused') return same;
      return {
        state: { ...state, mode: 'paused', after: null, caption: [L('cuadrito.paused')] },
        effects: [{ type: 'stopSpeaking' }, { type: 'stopListening' }, { type: 'clearSilenceTimer' }],
      };

    case 'RESUME':
      if (state.mode !== 'paused') return same;
      if (state.input === 'text') return { state: { ...state, mode: 'text', caption: [currentPrompt(state)] }, effects: [] };
      return say({ ...state, silenceStrikes: 0 }, [currentPrompt(state)], 'listen');

    case 'ENGINE_RESULT':
      if (state.mode !== 'processing') return same;
      return onEngine(state, event.turn);

    case 'ENGINE_FAILED':
      if (state.mode !== 'processing') return same;
      // The AI failed or ran out of quota: continue by hand, marked as not verified.
      return toText({ ...state, unverified: true }, 'ai_failed', [L('cuadrito.aiFailed')]);
  }
}

/** Runs a list of events from the initial state. Handy in tests. */
export function run(events: readonly ConversationEvent[], from: ConversationState = initialState): Step {
  let current: Step = { state: from, effects: [] };
  const all: Effect[] = [];
  for (const e of events) {
    current = step(current.state, e);
    all.push(...current.effects);
  }
  return { state: current.state, effects: all };
}
