/**
 * Question engine (step 9C).
 *
 * Owner: [R]. Plain rules over the catalog: no model, no AI, no network, no clock, no
 * randomness. It says which required fields to ask about next, at most three at a
 * time. See ./next.ts.
 *
 * Everything here is a propuesta pendiente de aprobación de Joshua: no spec
 * (.kiro/specs) exists for it.
 */
export { hasValue, stateOf, type AnswerState } from './answers';
export { nextQuestions } from './next';
export { MAX_QUESTIONS, QUESTION_PRIORITY } from './priority';
export type {
  Answer,
  AnswerSource,
  Answers,
  Question,
  QuestionResult,
  QuestionStatus,
} from './types';
