/**
 * Test helpers for the conversation. Synthetic data only.
 */
import type { EngineTurn } from '@/features/conversation/engine';
import { initialState, run, type ConversationEvent, type ConversationState, type Effect } from '@/features/conversation/machine';
import type { Note, Question } from '@/features/conversation/types';

export const money = (minorUnits: number, quote: string, extra: Partial<Note> = {}): Note => ({
  field: 'amount',
  labelKey: 'cuadrito.field.amount',
  value: { kind: 'money', minorUnits, currency: 'PEN' },
  quote,
  ...extra,
});

export const text = (field: string, value: string, quote = value): Note => ({
  field,
  labelKey: `cuadrito.field.${field === 'what' || field === 'place' || field === 'deadline' ? field : 'what'}`,
  value: { kind: 'text', text: value },
  quote,
});

export const question = (field: string, id = `q-${field}`): Question => ({
  id,
  field,
  // Its own key, so a test can tell an engine question from Cuadrito's opening line.
  key: `test.question.${field}`,
  quickReplies: [{ labelKey: 'cuadrito.answer.yes', answer: 'sí' }],
});

export const turn = (over: Partial<EngineTurn> = {}): EngineTurn => ({
  outcome: 'continue',
  noted: [],
  question: null,
  missing: [],
  ...over,
});

/** Events that take the conversation from the first screen to an open microphone. */
export const TO_LISTENING: readonly ConversationEvent[] = [
  { type: 'TAP_START', ttsAvailable: true },
  { type: 'SPEECH_DONE', completed: true }, // notice heard to the end
  { type: 'CONSENT_SAVED' },
  { type: 'MIC_GRANTED' },
  { type: 'SPEECH_DONE', completed: true }, // greeting + "¿Qué vamos a hacer?" + "Habla ahora."
];

export function listening(): ConversationState {
  return run(TO_LISTENING).state;
}

/** The person says `utterance`, the engine answers `engineTurn`, Cuadrito finishes talking. */
export function exchange(utterance: string, engineTurn: EngineTurn): ConversationEvent[] {
  return [
    { type: 'TRANSCRIPT', text: utterance },
    { type: 'ENGINE_RESULT', turn: engineTurn },
    { type: 'SPEECH_DONE', completed: true },
  ];
}

export const types = (effects: readonly Effect[]) => effects.map((e) => e.type);

export const saidKeys = (effects: readonly Effect[]): string[][] =>
  effects.filter((e): e is Extract<Effect, { type: 'say' }> => e.type === 'say').map((e) => e.lines.map((l) => l.key));

export { initialState, run };
