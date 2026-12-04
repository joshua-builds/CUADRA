/**
 * The question engine for the demo: Rogger's catalog, classifier and question rules,
 * plugged into the conversation.
 *
 * Owner: [R]. Reuses, without changing them:
 *   - src/features/catalog      fields of each kind of job, which ones are prices
 *   - src/features/classifier   which kind of job a sentence is about
 *   - src/features/questions    which required fields are still missing, in what order
 * and adds only what the conversation needs around them:
 *   - the refusal of loans and debts (./forbidden.ts), checked first on every turn;
 *   - reading each answer from the person's own words (./parse.ts). No model is called:
 *     the first sentence fills "trabajo a realizar", an answer fills the field that was
 *     asked, and an amount is read only from digits next to a money word.
 *
 * Plain rules, so the demo works without an AI and without quota. Gemini can replace the
 * reading later behind the same ConversationEngine; the conversation keeps checking that
 * every note is anchored in the person's words, whatever the engine.
 *
 * Decision taken here, against Rogger's classifier: `no_soportado` (electricity, moving,
 * events, farming) goes to the generic engine instead of being refused. The brief says
 * "El resto usa un motor genérico", and the seed data has an electrical job and a move.
 */
import { CATALOG, FALLBACK_CATEGORY_ID, type CatalogField, type CategoryId } from '@/features/catalog';
import { classify, type SignalConfig } from '@/features/classifier';
import { DEFAULT_SIGNALS } from '@/features/classifier/signals';
import { nextQuestions, type Answer, type Answers } from '@/features/questions';
import type { ConversationEngine, EngineInput, EngineTurn } from './engine';
import { checkForbidden, FORBIDDEN_SIGNALS_FOR_CLASSIFIER } from './forbidden';
import { hasMoneyCue, normalize, parseAmount, parseDate, readYesNo } from './parse';
import type { MissingField, Note, Question, QuickReply } from './types';

export const SIGNALS: SignalConfig = { ...DEFAULT_SIGNALS, forbidden: FORBIDDEN_SIGNALS_FOR_CLASSIFIER };

export const SCOPE_FIELD = 'alcance';
export const PRICE_FIELD = 'monto_total';

export const fieldLabelKey = (fieldId: string) => `catalog.field.${fieldId}`;
export const fieldAskKey = (fieldId: string) => `catalog.ask.${fieldId}`;
export const choiceLabelKey = (choiceId: string) => `catalog.choice.${choiceId}`;

/** Words that point at each "who puts it" answer. "yo" is left out: it depends on who speaks. */
const CHOICE_WORDS: Record<string, readonly string[]> = {
  both: ['los dos', 'ambos', 'cada uno', 'mitad', 'entre los dos', 'una parte'],
  nobody: ['no hace falta', 'nadie', 'no se necesita', 'no necesita', 'ninguno'],
  client: ['cliente', 'quien paga', 'el dueno', 'la duena', 'el senor', 'la senora', 'usted', 'ustedes'],
  provider: ['maestro', 'quien hace', 'trabajador', 'el que hace', 'la que hace', 'contratista'],
};

/** The choice the person picked, or null when it is unclear. Never guessed. */
export function matchChoice(field: Extract<CatalogField, { type: 'choice' }>, text: string): string | null {
  const said = ` ${normalize(text)} `;
  const exact = field.choices.find((c) => normalize(c.label) === normalize(text));
  if (exact) return exact.id;
  const hits = field.choices.filter((c) => (CHOICE_WORDS[c.id] ?? []).some((w) => said.includes(` ${w} `)));
  // "los dos" also contains words of other options; it wins when it is said.
  if (hits.some((c) => c.id === 'both')) return 'both';
  if (hits.some((c) => c.id === 'nobody')) return 'nobody';
  return hits.length === 1 ? (hits[0] as { id: string }).id : null;
}

function quickRepliesFor(field: CatalogField): QuickReply[] {
  if (field.type === 'choice') return field.choices.map((c) => ({ labelKey: choiceLabelKey(c.id), answer: c.label }));
  if (field.type === 'yes_no') {
    return [
      { labelKey: 'catalog.answer.yes', answer: 'sí' },
      { labelKey: 'catalog.answer.no', answer: 'no' },
    ];
  }
  return [];
}

/** Reads the answer to `field` from what the person said. Null when it is not there. */
export function readField(field: CatalogField, utterance: string, today: Date): Note | null {
  const text = utterance.trim();
  if (text.length === 0) return null;
  const base = { field: field.id, labelKey: fieldLabelKey(field.id), quote: text };
  switch (field.type) {
    case 'money': {
      const a = parseAmount(text);
      if (!a) return null;
      return {
        ...base,
        value: { kind: 'money', minorUnits: a.minorUnits, currency: a.currency },
        ...(a.approximate ? { approximate: true } : {}),
        ...(a.needsConfirmation ? { needsConfirmation: true } : {}),
      };
    }
    case 'date': {
      const d = parseDate(text, today);
      return d ? { ...base, value: { kind: 'date', iso: d } } : null;
    }
    case 'number': {
      const nums = text.match(/\d+/g) ?? [];
      return nums.length === 1 ? { ...base, value: { kind: 'text', text } } : null;
    }
    case 'yes_no':
      return readYesNo(text) ? { ...base, value: { kind: 'text', text } } : null;
    case 'choice':
    case 'text':
    case 'list':
      // What the person said, as said. A choice keeps their words; the option they picked
      // is read again from those words when the engine needs it.
      return { ...base, value: { kind: 'text', text } };
  }
}

/** A note in the shape Rogger's question rules expect. Always `source: 'user'`. */
function toAnswer(field: CatalogField, note: Note): Answer | undefined {
  const v = note.value;
  const user = (value: unknown): Answer => ({ value, source: 'user' });
  switch (field.type) {
    case 'money':
      return v.kind === 'money' ? user({ minorUnits: v.minorUnits, currency: v.currency }) : undefined;
    case 'date':
      return v.kind === 'date' ? user(v.iso) : undefined;
    case 'text':
      return v.kind === 'text' ? user(v.text) : undefined;
    case 'list':
      return v.kind === 'text' ? user([v.text]) : undefined;
    case 'number': {
      const n = v.kind === 'text' ? /\d+/.exec(v.text) : null;
      return n ? user(Number(n[0])) : undefined;
    }
    case 'yes_no': {
      const yn = v.kind === 'text' ? readYesNo(v.text) : null;
      return yn ? user(yn === 'yes') : undefined;
    }
    case 'choice': {
      const id = v.kind === 'text' ? matchChoice(field, v.text) : null;
      return id ? user(id) : undefined;
    }
  }
}

export interface CatalogEngineOptions {
  /** The device date, for "el viernes". Injectable for tests. */
  today?: () => Date;
}

export interface CatalogEngine extends ConversationEngine {
  /** The kind of job, once known. Null before the first meaningful sentence. */
  category(): CategoryId | null;
}

/** One engine per conversation: it remembers the kind of job and the last field asked. */
export function createCatalogEngine(options: CatalogEngineOptions = {}): CatalogEngine {
  const today = options.today ?? (() => new Date());
  let category: CategoryId | null = null;
  let asked: string | null = null;

  const fieldOf = (id: string): CatalogField | undefined =>
    category ? CATALOG[category].fields.find((f) => f.id === id) : undefined;

  function result(noted: Note[], known: Readonly<Record<string, Note>>): EngineTurn {
    const cat = category ?? FALLBACK_CATEGORY_ID;
    const all: Record<string, Note> = { ...known };
    for (const n of noted) all[n.field] = n;
    const answers: Record<string, Answer> = {};
    for (const field of CATALOG[cat].fields) {
      const note = all[field.id];
      const answer = note ? toAnswer(field, note) : undefined;
      if (answer) answers[field.id] = answer;
    }
    const next = nextQuestions(cat, answers as Answers);
    // Never a field that already has a note, even if the note could not be read as an answer.
    const pick = next.questions.find((q) => !all[q.fieldId]);
    const field = pick ? fieldOf(pick.fieldId) ?? CATALOG[cat].fields.find((f) => f.id === pick.fieldId) : undefined;
    const question: Question | null =
      pick && field
        ? { id: `${cat}.${pick.fieldId}`, field: pick.fieldId, key: fieldAskKey(pick.fieldId), quickReplies: quickRepliesFor(field) }
        : null;
    asked = question?.field ?? null;
    const missing: MissingField[] = CATALOG[cat].fields
      .filter((f) => f.required && !all[f.id])
      .map((f) => ({ field: f.id, labelKey: fieldLabelKey(f.id) }));
    return { outcome: 'continue', noted, question, missing };
  }

  const scopeQuestion = (): EngineTurn => {
    asked = SCOPE_FIELD;
    return {
      outcome: 'continue',
      noted: [],
      question: { id: 'opening', field: SCOPE_FIELD, key: 'cuadrito.ask.what', quickReplies: [] },
      missing: [],
    };
  };

  return {
    category: () => category,
    async turn(input: EngineInput): Promise<EngineTurn> {
      const text = input.utterance;
      // 1. Loans, debts, interest: refused before anything else, on every turn.
      if (checkForbidden(text).forbidden) return { outcome: 'forbidden', noted: [], question: null, missing: [] };

      // 2. The first meaningful sentence says what the job is.
      if (category === null) {
        const c = classify(text, SIGNALS);
        if (c.category === 'prohibido') return { outcome: 'forbidden', noted: [], question: null, missing: [] };
        const words = normalize(text).split(' ').filter(Boolean);
        // "mmm", "hola": nothing to write down yet. Asked again, not counted.
        if (c.matchedSignals.length === 0 && words.length < 2) return scopeQuestion();
        category = c.category === 'no_soportado' ? FALLBACK_CATEGORY_ID : c.category;
        const scope = fieldOf(SCOPE_FIELD);
        const noted: Note[] = [];
        if (scope) {
          const note = readField(scope, text, today());
          if (note) noted.push(note);
        }
        const price = fieldOf(PRICE_FIELD);
        if (price && hasMoneyCue(text)) {
          const note = readField(price, text, today());
          if (note) noted.push(note);
        }
        return result(noted, input.notes);
      }

      // 3. Later sentences answer the field that was asked.
      const noted: Note[] = [];
      const field = asked ? fieldOf(asked) : undefined;
      if (field && !input.notes[field.id]) {
        const note = readField(field, text, today());
        if (note) noted.push(note);
      }
      // A price said in passing is kept too, if it is still missing.
      const price = fieldOf(PRICE_FIELD);
      if (price && field?.id !== PRICE_FIELD && !input.notes[PRICE_FIELD] && hasMoneyCue(text)) {
        const note = readField(price, text, today());
        if (note) noted.push(note);
      }
      return result(noted, input.notes);
    },
  };
}
