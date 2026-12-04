/**
 * What Cuadrito always refuses: loans, debts, interest, daily collection, "gota a gota".
 *
 * Owner: [R]. Spec: motor-preguntas MOT-2. The list is the one the team gave in the brief
 * for "Habla con Cuadrito". It is checked before anything else, on every turn, with plain
 * rules: an AI failure, an AI that is talked out of it, or a sentence that mixes a job with
 * a loan can never let it through.
 *
 * Resistant to the noise people and speech engines produce: capitals, missing or extra
 * accents, repeated letters ("prestaaamo"), letters spaced out ("p r e s t a m o"),
 * punctuation in the middle ("prés-tamo"), and digits used as letters ("pr3stamo").
 *
 * It errs on the side of refusing. Words that are common in normal jobs are left out on
 * purpose: "debe" ("debe terminar el viernes"), "interesa" ("me interesa"), "préstame"
 * without money ("préstame una escalera"), "pago diario" (a day wage).
 */

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a' };

/** Lowercase words, no accents, no repeated letters, spaced-out letters joined. */
export function hardTokens(text: string): string[] {
  return tokenize(text).tokens;
}

/** Tokens, plus the ones that came from joining spaced-out letters. */
function tokenize(text: string): { tokens: string[]; joinedRuns: string[] } {
  const plain = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    // Punctuation and symbols inside a word ("prés-tamo", "p.r.e.s.t.a.m.o") are dropped.
    .replace(/([a-z0-9@])[-.'_*·]+(?=[a-z0-9@])/g, '$1')
    // Punctuation between words ("terma, p r é s t a m e") ends a run of spaced-out letters.
    .replace(/[^a-z0-9@%\s]+/g, ' | ')
    .replace(/\s+/g, ' ')
    .trim();
  const raw = plain.length === 0 ? [] : plain.split(' ');
  // Join runs of three or more single characters: "p r e s t a m o", "p r 3 s t 0".
  // Shorter runs ("y 3 casas") are left alone so a lone number stays a number.
  const joined: string[] = [];
  const runs: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length >= 3 && run.some((c) => /[a-z]/.test(c))) {
      joined.push(run.join(''));
      runs.push(run.join(''));
    } else joined.push(...run);
    run = [];
  };
  for (const w of raw) {
    if (w === '|') {
      flush();
      continue;
    }
    if (w.length === 1 && /[a-z0-9@]/.test(w)) {
      run.push(w);
      continue;
    }
    flush();
    joined.push(w);
  }
  flush();
  const clean = (w: string) =>
    // A digit or @ inside a word is a letter in disguise; a number on its own stays a number.
    (/[a-z]/.test(w) ? w.replace(/[013457@]/g, (c) => LEET[c] ?? c) : w)
      // "prestaaamo" -> "prestamo". Applied to the lists too, so they compare equal.
      .replace(/([a-z])\1+/g, '$1');
  return { tokens: joined.map(clean), joinedRuns: runs.map(clean) };
}

const squash = (word: string) => hardTokens(word).join(' ');

/** A word that starts with one of these is refused. */
// "prestamo", not "prestam": "préstame una escalera" is not a loan.
const PREFIXES = ['prestamo', 'prestamis', 'usur', 'endeud', 'deud', 'agiot'].map(squash);
/** Whole words that are refused. Not "interesa", not "interesante". */
const WORDS = ['interes', 'intereses', 'gotagota', 'gotaagota', 'cobradiario'].map(squash);
/** Phrases that are refused. */
const PHRASES = [
  'gota a gota',
  'gota gota',
  'cobro diario',
  'cobros diarios',
  'cobrar diario',
  'cobranza diaria',
  'cobro por dia',
  'tasa de interes',
  'plata a interes',
  'por ciento diario',
  'por ciento semanal',
  'por ciento mensual',
].map((p) => p.split(' ').map(squash));
/** Lending verbs. Refused when money follows within a few words. */
const LEND = ['presto', 'prestar', 'prestame', 'prestarte', 'prestarle', 'prestas', 'presta', 'preste', 'prestaria', 'prestamos'].map(squash);
const MONEY_WORDS = ['plata', 'dinero', 'sol', 'soles', 'luca', 'lucas', 'billete', 'billetes', 'efectivo', 'dolares'].map(squash);
const RATE_PERIOD = ['diario', 'diaria', 'semanal', 'mensual', 'interes'].map(squash);

function hasPhrase(tokens: readonly string[], phrase: readonly string[]): boolean {
  for (let i = 0; i + phrase.length <= tokens.length; i++) {
    if (phrase.every((w, j) => tokens[i + j] === w)) return true;
  }
  return false;
}

export interface ForbiddenCheck {
  forbidden: boolean;
  /** Which rule matched. For tests and counters only; never the person's words. */
  rule: 'prefix' | 'word' | 'phrase' | 'lend_money' | 'rate' | null;
}

export function checkForbidden(text: string): ForbiddenCheck {
  const { tokens, joinedRuns } = tokenize(text);
  // Spaced-out letters can swallow a short word before them ("plata a i n t e r é s" joins
  // into "ainteres"), so the start of a joined run is also tried one or two letters in.
  const candidates = [...tokens, ...joinedRuns.flatMap((r) => [r.slice(1), r.slice(2)])];
  if (candidates.some((t) => PREFIXES.some((p) => t.startsWith(p)))) return { forbidden: true, rule: 'prefix' };
  if (candidates.some((t) => WORDS.includes(t))) return { forbidden: true, rule: 'word' };
  // Inside spaced-out letters word limits are lost, so the terms are searched anywhere.
  for (const r of joinedRuns) {
    if (PREFIXES.some((p) => r.includes(p)) || WORDS.some((w) => w.length >= 6 && r.includes(w))) {
      return { forbidden: true, rule: 'word' };
    }
    const at = tokens.indexOf(r);
    if (LEND.some((l) => l.length >= 5 && r.includes(l)) && tokens.slice(at + 1, at + 5).some((x) => /^\d/.test(x) || MONEY_WORDS.includes(x))) {
      return { forbidden: true, rule: 'lend_money' };
    }
  }
  if (PHRASES.some((p) => hasPhrase(tokens, p))) return { forbidden: true, rule: 'phrase' };
  for (let i = 0; i < tokens.length; i++) {
    if (!LEND.includes(tokens[i] as string)) continue;
    const after = tokens.slice(i + 1, i + 5);
    if (after.some((t) => /^\d/.test(t) || MONEY_WORDS.includes(t))) return { forbidden: true, rule: 'lend_money' };
  }
  // "20% diario", "10 por ciento semanal": a rate with a period.
  const hasPercent = tokens.some((t) => t.includes('%')) || hasPhrase(tokens, ['por', 'ciento']);
  if (hasPercent && tokens.some((t) => RATE_PERIOD.includes(t.replace(/%/g, '')))) return { forbidden: true, rule: 'rate' };
  return { forbidden: false, rule: null };
}

/**
 * The same list in the shape of the classifier's signals (src/features/classifier), as a
 * second line of defence. The classifier matches whole words without stemming, so both
 * singular and plural are listed.
 */
export const FORBIDDEN_SIGNALS_FOR_CLASSIFIER: readonly string[] = [
  'préstamo',
  'préstamos',
  'prestamista',
  'interés',
  'intereses',
  'deuda',
  'deudas',
  'gota a gota',
  'cobro diario',
  'usura',
];
