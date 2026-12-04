/**
 * Types of the question engine.
 *
 * Owner: [R]. Pure rules, no model and no AI. The engine reads the catalog
 * (src/features/catalog) and asks only about required fields that are still missing.
 *
 * Nothing in this folder comes from a spec (.kiro/specs does not exist), so all of it
 * is a propuesta pendiente de aprobación de Joshua.
 */
import type { Choice, FieldType } from '@/features/catalog';
import type { DraftTerms } from '@/shared/types';

/** Where an answer came from. Only the user may give a price. */
export type AnswerSource = 'user' | 'inferred';

export interface Answer {
  /** The answer, in the shape of the field's type. See ./answers.ts. */
  readonly value: unknown;
  /**
   * `user`: the user said or typed it. `inferred`: a rule or a model suggested it.
   * An answer that does not say `user` is treated as inferred.
   */
  readonly source: AnswerSource;
}

/** Answers so far, by field id. */
export type Answers = Readonly<Record<string, Answer | undefined>>;

export interface Question {
  /** The catalog field this asks about. */
  readonly fieldId: string;
  /** Spanish, taken from the label of the catalog field. */
  readonly text: string;
  readonly type: FieldType;
  /** Only for `choice` fields. */
  readonly choices?: readonly Choice[];
  /**
   * True when the field is a price or an amount. The question only asks the user to
   * say it: it never carries a suggested value, a range, an average or a default.
   */
  readonly isPrice: boolean;
  /** The `DraftTerms` key the answer fills, or null when there is none yet. */
  readonly termsKey: keyof DraftTerms | null;
  /**
   * False when `DraftTerms` has no slot for this answer yet (`termsKey` is null). The
   * question is still asked; where the answer is kept is for Joshua to decide.
   */
  readonly hasDestination: boolean;
}

/**
 * - `pendiente`: there are required fields still missing.
 * - `completo`: no required field is missing.
 * - `no_soportado` and `prohibido`: nothing is asked.
 */
export type QuestionStatus = 'pendiente' | 'completo' | 'no_soportado' | 'prohibido';

export interface QuestionResult {
  readonly status: QuestionStatus;
  /** At most MAX_QUESTIONS, in priority order. */
  readonly questions: readonly Question[];
  /** How many required fields are still missing, whether or not they are asked now. */
  readonly missingRequired: number;
  /**
   * Fields whose answer was ignored because it was inferred and the field is never
   * inferred (every price). They are still missing. In catalog order.
   */
  readonly ignoredInferred: readonly string[];
}
