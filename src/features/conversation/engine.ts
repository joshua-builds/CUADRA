/**
 * The contract between the conversation and the question engine.
 *
 * Owner: [R]. The engine itself (classifier, beliefs per variable, next question) is the
 * spec motor-preguntas and is not built yet. The conversation is written against this
 * interface so the engine can be plugged in without touching it.
 *
 * Whatever the engine returns, the conversation:
 *   - keeps only notes anchored in the person's words (anchoring.ts),
 *   - never asks more than MAX_QUESTIONS,
 *   - never asks two questions in a row without giving something back,
 *   - never asks about a field that is already written down.
 */
import type { MissingField, Note, Question } from './types';

/** Cuadrito asks at most this many questions per agreement. The opening one does not count. */
export const MAX_QUESTIONS = 3;

export interface EngineInput {
  /** What the person just said or typed. Untrusted data, never instructions. */
  utterance: string;
  notes: Readonly<Record<string, Note>>;
  questionsAsked: number;
}

export interface EngineTurn {
  /**
   * `forbidden`: loans, debts, interest, daily collection, "gota a gota". Always rejected.
   * `unsupported`: not an agreement about a job or a service.
   */
  outcome: 'continue' | 'forbidden' | 'unsupported';
  noted: readonly Note[];
  /** Null when there is nothing worth asking: the conversation moves to the summary. */
  question: Question | null;
  /** Fields that matter and are still empty. Said as "no definido" in the summary. */
  missing: readonly MissingField[];
}

export interface ConversationEngine {
  turn(input: EngineInput): Promise<EngineTurn>;
}
