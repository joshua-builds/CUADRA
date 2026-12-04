/**
 * Reading values out of what the person said.
 *
 * Owner: [R]. Spec: .kiro/specs/cuadrito-voz/ (VOZ-7) and motor-preguntas (MOT-9, MOT-10).
 *
 * These functions only read. They never complete, round up or guess: a value comes out
 * only when the words contain it. Speech engines write numbers as digits, so the amount
 * parser reads digits, separators and "mil". Numbers spelled out in words ("ochocientos")
 * are not parsed and stay unread, which means Cuadrito asks instead of guessing.
 */

/** Lowercase, no accents, one space between words. Used for comparisons only. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[¿?¡!.,;:"'()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ParsedAmount {
  /** Whole céntimos. */
  minorUnits: number;
  currency: 'PEN' | 'USD';
  /** "como", "unos", "más o menos". */
  approximate: boolean;
  /** Slang such as "lucas": read back before keeping it. */
  needsConfirmation: boolean;
}

const APPROXIMATE = /\b(como|unos|unas|aprox|aproximadamente|mas o menos|cerca de|alrededor de)\b/;
const SLANG_MONEY = /\b(lucas?|soles? de lucas)\b/;
const DOLLARS_WORD = /\b(dolar|dolares|usd)\b/;
const DOLLARS_SIGN = /us\$|(^|[^s/])\$\s*\d/;

/**
 * Reads one amount of money. Returns null when there is no number, or more than one, so
 * an ambiguous sentence is asked about instead of resolved by Cuadrito.
 *
 *   "800"            -> 80000
 *   "S/ 1,250.50"    -> 125050
 *   "1.250"          -> 125000   (dot as thousands separator, Peruvian usage)
 *   "2 mil"          -> 200000
 *   "mil quinientos" -> null     (words are not read)
 *   "como 800"       -> 80000, approximate
 *   "800 lucas"      -> 80000, needsConfirmation
 */
export function parseAmount(text: string): ParsedAmount | null {
  const raw = text.toLowerCase();
  const plain = normalize(text);
  // Keep digits with their separators together: "1,250.50", "1.250", "2 500". A space only
  // joins a group of exactly three digits, so "3 cuartos por 800" stays two numbers.
  const matches = [
    ...raw.matchAll(/\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?!\d)/g),
  ].map((m) => m[0].trim());
  const numbers = matches.filter((m) => m.length > 0);
  if (numbers.length !== 1) return null;
  const token = numbers[0] as string;

  const minor = toMinorUnits(token);
  if (minor === null) return null;

  // "2 mil", "2mil": the only word multiplier that is read.
  const after = raw.slice(raw.indexOf(token) + token.length);
  const multiplied = /^\s*mil\b/.test(after) ? minor * 1000 : minor;
  if (!Number.isSafeInteger(multiplied) || multiplied <= 0) return null;

  return {
    minorUnits: multiplied,
    currency: DOLLARS_WORD.test(plain) || DOLLARS_SIGN.test(raw) ? 'USD' : 'PEN',
    approximate: APPROXIMATE.test(plain),
    needsConfirmation: SLANG_MONEY.test(plain),
  };
}

/** "1,250.50" or "1.250" or "800" to céntimos, or null when the shape is unclear. */
function toMinorUnits(token: string): number | null {
  const compact = token.replace(/\s+/g, '');
  // Grouped thousands with an optional decimal part: 1,250 / 1.250 / 1,250.50 / 1.250,50
  const grouped = /^(\d{1,3})([.,]\d{3})+([.,]\d{1,2})?$/.exec(compact);
  if (grouped) {
    const decimalSep = grouped[3]?.[0];
    const groupSep = grouped[2]?.[0];
    if (decimalSep !== undefined && decimalSep === groupSep) return null;
    const [intPart, decPart = ''] = decimalSep ? splitLast(compact, decimalSep) : [compact, ''];
    return Number(intPart.replace(/[.,]/g, '')) * 100 + Number(decPart.padEnd(2, '0'));
  }
  // Plain with an optional decimal part: 800 / 800.5 / 800,50
  const plain = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(compact);
  if (plain) {
    return Number(plain[1]) * 100 + Number((plain[2] ?? '').padEnd(2, '0'));
  }
  return null;
}

function splitLast(text: string, sep: string): [string, string] {
  const i = text.lastIndexOf(sep);
  return [text.slice(0, i), text.slice(i + 1)];
}

const MONEY_CUE = /\b(soles?|sol|lucas?|dolares?|precio|cobro|cobra|cobrar|cobrare|cuesta|sale|pago|pagar|pagan|total|todo costo)\b/;

/**
 * True when the sentence talks about money, so a lone number in it can be read as a price.
 * "pinto 3 cuartos" has a number but no price; "cobro 800" has both.
 */
export function hasMoneyCue(text: string): boolean {
  return MONEY_CUE.test(normalize(text)) || /s\/|\$/i.test(text);
}

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
] as const;
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'] as const;

const iso = (y: number, m: number, d: number): string =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

function validDay(y: number, m: number, d: number): boolean {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Reads one delivery date, relative to `today` (the device date, America/Lima implied).
 * The result is always read back to the person before it is kept.
 *
 *   "hoy", "mañana", "pasado mañana"
 *   "el viernes"            the next Friday (a week from now if today is Friday)
 *   "el 20 de diciembre"    this year, or next year if that day already passed
 *   "20/12", "20-12-2026"
 *   "a fin de mes"          the last day of this month
 *
 * Returns null when there is no date, or more than one kind of date in the sentence.
 */
export function parseDate(text: string, today: Date): string | null {
  const n = normalize(text);
  const y0 = today.getFullYear();
  const m0 = today.getMonth() + 1;
  const d0 = today.getDate();
  const base = Date.UTC(y0, m0 - 1, d0);
  const plusDays = (k: number) => {
    const dt = new Date(base + k * 86_400_000);
    return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  };
  const found: string[] = [];

  if (/\bpasado manana\b/.test(n)) found.push(plusDays(2));
  else if (/\bmanana\b/.test(n)) found.push(plusDays(1));
  if (/\bhoy\b/.test(n)) found.push(plusDays(0));
  if (/\bfin de mes\b/.test(n)) found.push(iso(y0, m0, new Date(Date.UTC(y0, m0, 0)).getUTCDate()));

  const named = new RegExp(`\\b(\\d{1,2}) de (${MONTHS.join('|')})(?: de(?:l)? (\\d{4}))?\\b`).exec(n);
  if (named) {
    const d = Number(named[1]);
    const m = MONTHS.indexOf(named[2] as (typeof MONTHS)[number]) + 1;
    let y = named[3] ? Number(named[3]) : y0;
    if (!named[3] && (m < m0 || (m === m0 && d < d0))) y += 1;
    if (validDay(y, m, d)) found.push(iso(y, m, d));
  }

  const numeric = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/.exec(text);
  if (numeric && !named) {
    const d = Number(numeric[1]);
    const m = Number(numeric[2]);
    let y = numeric[3] ? Number(numeric[3]) : y0;
    if (y < 100) y += 2000;
    if (!numeric[3] && (m < m0 || (m === m0 && d < d0))) y += 1;
    if (validDay(y, m, d)) found.push(iso(y, m, d));
  }

  const weekday = new RegExp(`\\b(${WEEKDAYS.join('|')})\\b`).exec(n);
  if (weekday && !named && !numeric) {
    const target = WEEKDAYS.indexOf(weekday[1] as (typeof WEEKDAYS)[number]);
    const diff = (target - today.getDay() + 7) % 7 || 7;
    found.push(plusDays(diff));
  }

  const unique = [...new Set(found)];
  return unique.length === 1 ? (unique[0] as string) : null;
}

const YES = /^(si|sip|claro|correcto|exacto|esta bien|ok|okey|dale|asi es|de acuerdo|eso es|ya)\b/;
const NO = /^(no|nop|negativo|esta mal|incorrecto)\b/;

/** The person's answer to "¿Está bien?". Null when it is neither a yes nor a no. */
export function readYesNo(text: string): 'yes' | 'no' | null {
  const n = normalize(text);
  if (NO.test(n)) return 'no';
  if (YES.test(n)) return 'yes';
  return null;
}

const REPEAT = /\b(repite|repiteme|repetir|que anotaste|que tienes anotado|otra vez|de nuevo|no escuche)\b/;

/** "repite", "¿qué anotaste?": the person wants to hear what was written down. */
export function isRepeatRequest(text: string): boolean {
  return REPEAT.test(normalize(text));
}

/**
 * "no, eran 800", "me equivoqué, son 900", "perdón, 750", "mejor 600".
 * Returns the part that holds the new value, or null when the sentence is not a correction.
 */
export function readCorrection(text: string): string | null {
  const n = text.trim();
  const m =
    /^\s*(?:no+|nop|perd[oó]n|disculpa|me equivoqu[eé]|corrijo|mejor dicho|mejor)(?=[\s,.:;-]|$)\s*[,.:;-]?\s*(?:(?:no\s*[,.]?\s*)?(?:eran|era|son|es|fueron|fue|ser[aá]n?|serian?|ser[ií]a|digo|quise decir|en realidad)\s+)?(.+)$/i.exec(
      n,
    );
  if (!m) return null;
  const rest = (m[1] ?? '').trim();
  // "no" alone, or "no sé", is not a correction.
  if (rest.length === 0 || /^(se|lo se|estoy seguro|me acuerdo)\b/i.test(normalize(rest))) return null;
  // "no incluye muebles" states what is left out. It is an answer, not a correction.
  if (/^no\s+(?:se\s+)?(?:incluy\w*|cubr\w*|entra\w*)\b/i.test(normalize(n))) return null;
  return rest;
}
