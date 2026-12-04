/**
 * AI boundary.
 *
 * The model turns dictated speech into draft structured terms. It never decides
 * anything: the user corrects the draft on the Review screen and only then can
 * confirm. Two hard rules, both enforced in .kiro/specs/motor-preguntas/:
 *
 *   1. A model output is a suggestion with a confidence, never a committed value.
 *   2. No personal identifier is sent to the model. The transcript is stripped of
 *      names, DNI numbers and phone numbers before it leaves the device boundary.
 *
 * Owner: [A].
 */
import type { z } from 'zod';
import { draftTermsSchema } from '@/shared/schemas';
import type { DraftTerms } from '@/shared/types';

export interface Suggestion<T> {
  value: T;
  /** 0 to 1. Below the review threshold the field is shown empty, not guessed. */
  confidence: number;
}

export type SuggestedTerms = {
  [K in keyof DraftTerms]: Suggestion<DraftTerms[K]> | null;
};

export interface StructureOptions {
  locale: 'es-PE' | 'en-US';
  /** Transcript after local redaction. See redactTranscript. */
  transcript: string;
}

/** Fields below this confidence are left blank for the user to fill in. */
export const REVIEW_THRESHOLD = 0.7;

export function redactTranscript(_raw: string): string {
  throw new Error('Not implemented: see .kiro/specs/motor-preguntas/tasks.md');
}

// ---------------------------------------------------------------------------
// [R] Everything below was added to connect the AI behind an interface.
//
// Two implementations of AiClient:
//   - SimulatedAiClient: no network, same input gives the same output. It is the
//     default, so development, tests and demos never reach a model by accident.
//   - RealAiClient: sends the redacted transcript through a transport that the
//     app injects. There is no transport until decision D4 (speech engine and
//     model) is made, so it fails with AiNotConfiguredError. This file imports no
//     AI SDK on purpose.
//
// The mode comes from VITE_AI_MODE ("simulated" or "real"), read when called and
// not when the file loads. Any other value is an error, not a silent default.
// ---------------------------------------------------------------------------

export type AiMode = 'simulated' | 'real';

/** VITE_AI_MODE holds a value other than "simulated" or "real". */
export class AiConfigError extends Error {
  constructor() {
    super('Invalid VITE_AI_MODE: use "simulated" or "real".');
    this.name = 'AiConfigError';
  }
}

/** Real mode was asked for but no transport was injected (decision D4 is open). */
export class AiNotConfiguredError extends Error {
  constructor() {
    super('The real AI client has no transport yet. Use VITE_AI_MODE=simulated.');
    this.name = 'AiNotConfiguredError';
  }
}

/** The transport answered with something that is not an object of suggestions. */
export class AiResponseError extends Error {
  constructor() {
    super('The AI response is not in the expected shape.');
    this.name = 'AiResponseError';
  }
}

export interface AiClient {
  readonly mode: AiMode;
  /** The transcript must already be redacted. The result is suggestions, never values. */
  structure(options: StructureOptions): Promise<SuggestedTerms>;
}

/** Sends a redacted transcript to a model and returns its raw answer, unparsed. */
export type AiTransport = (options: StructureOptions) => Promise<unknown>;

/**
 * Reads VITE_AI_MODE. Unset or empty means "simulated". Anything other than the
 * two known values throws AiConfigError.
 */
export function getAiMode(value: string | undefined = import.meta.env.VITE_AI_MODE): AiMode {
  if (value === undefined || value === '') return 'simulated';
  if (value === 'simulated' || value === 'real') return value;
  throw new AiConfigError();
}

const SIMULATED_WHAT_MAX = 200;

/**
 * Deterministic stand-in for the model. The description is the transcript itself at
 * high confidence, and the amount is a fixed one at low confidence, so the screens
 * and tests meet both a filled field and a field that stays blank. The locale does
 * not change the answer. It makes no network call and reads no clock.
 */
export class SimulatedAiClient implements AiClient {
  readonly mode = 'simulated';

  async structure(options: StructureOptions): Promise<SuggestedTerms> {
    const what = options.transcript.trim().slice(0, SIMULATED_WHAT_MAX).trim();
    return {
      what: what.length >= 3 ? { value: what, confidence: 0.9 } : null,
      // Below REVIEW_THRESHOLD on purpose: applySuggestions must leave it blank.
      amount: { value: { minorUnits: 100_000, currency: 'PEN' }, confidence: 0.55 },
      deadline: null,
      includes: null,
      excludes: null,
      place: null,
    };
  }
}

/**
 * Parses what a transport returned. A field that is missing or does not pass its
 * schema becomes null (blank), so one bad field does not lose the others. Confidence
 * is not range-checked here: applySuggestions treats an invalid one as low.
 */
function parseSuggestions(raw: unknown): SuggestedTerms {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new AiResponseError();
  const source = raw as Record<string, unknown>;
  const field = <K extends keyof DraftTerms>(
    key: K,
    schema: z.ZodType<DraftTerms[K], z.ZodTypeDef, unknown>,
  ): Suggestion<DraftTerms[K]> | null => {
    const candidate = source[key];
    if (typeof candidate !== 'object' || candidate === null) return null;
    const { value, confidence } = candidate as { value?: unknown; confidence?: unknown };
    if (typeof confidence !== 'number') return null;
    const parsed = schema.safeParse(value);
    return parsed.success ? { value: parsed.data, confidence } : null;
  };
  const shape = draftTermsSchema.shape;
  return {
    what: field('what', shape.what),
    amount: field('amount', shape.amount),
    deadline: field('deadline', shape.deadline),
    includes: field('includes', shape.includes),
    excludes: field('excludes', shape.excludes),
    place: field('place', shape.place),
  };
}

export class RealAiClient implements AiClient {
  readonly mode = 'real';

  constructor(private readonly transport: AiTransport | null = null) {}

  async structure(options: StructureOptions): Promise<SuggestedTerms> {
    if (this.transport === null) throw new AiNotConfiguredError();
    return parseSuggestions(await this.transport(options));
  }
}

let defaultTransport: AiTransport | null = null;

/** Injects the transport that real mode uses. Pass null to remove it. */
export function setAiTransport(transport: AiTransport | null): void {
  defaultTransport = transport;
}

/**
 * Builds the client for a mode. Without arguments it reads VITE_AI_MODE, so the
 * default is the simulated one.
 */
export function createAiClient(
  mode: AiMode = getAiMode(),
  transport: AiTransport | null = defaultTransport,
): AiClient {
  return mode === 'real' ? new RealAiClient(transport) : new SimulatedAiClient();
}

/** Same signature as before. It delegates to the client chosen by configuration. */
export async function structureTerms(options: StructureOptions): Promise<SuggestedTerms> {
  return createAiClient().structure(options);
}