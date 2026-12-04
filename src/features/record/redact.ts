/**
 * Local redaction of a transcript, before anything is sent to a model.
 *
 * Owner: [R]. Pure functions, no I/O, nothing is logged. When in doubt they
 * redact too much: losing a word is cheaper than leaking an identifier.
 *
 * What is redacted (decisions agreed with the team):
 *   - DNI: exactly 8 digits, written together. No carné, RUC or passport.
 *   - Phone: 9 digits starting with 9, with an optional `+51` or `51` prefix.
 *     Spaces and hyphens between digits are accepted. No landlines.
 *   - Names: only the names we already know, the display names of the creator
 *     and of the counterpart. The full name and each word of it (3 letters or
 *     more, particles like "de" or "los" excluded) are matched, ignoring case
 *     and accents, as whole words only.
 *
 * Known gaps. Redaction is not complete, and nothing here should be described
 * as if it were:
 *   - Numbers dictated in words ("nueve uno dos...") are not redacted.
 *   - Names that are not in `knownNames` are not redacted.
 *   - A DNI check digit written after a hyphen ("12345678-9") leaves the "-9".
 *   - Digit runs of any other length are left alone.
 *   - This protects text only. Raw audio is a separate path.
 *
 * Amounts can be caught by mistake ("12345678 soles" looks like a DNI). That is
 * intended.
 */

export const PLACEHOLDER = {
  dni: '[DNI]',
  phone: '[TELÉFONO]',
  name: '[NOMBRE]',
} as const;

// No regex lookbehind anywhere in this file: Safari before 16.4 fails to parse
// it, and the whole file then fails to load. "Not preceded by a digit" is
// written as a captured boundary, `(^|\D)`, which is the start of the text or one
// character that is not a digit. The replacement puts that character back. The
// boundary is never part of a neighbouring match, because a match ends before the
// character that follows it (the lookahead `(?!\d)` does not consume it).
const SEP = '[\\s-]';
const PHONE = new RegExp(`(^|\\D)(?:(?:\\+\\s?)?51${SEP}?)?9(?:${SEP}?\\d){8}(?!\\d)`, 'g');
const DNI = /(^|\D)\d{8}(?!\d)/g;

/** Redacts DNI and phone numbers. Phones go first so a phone is never read as a DNI. */
export function redactIdentifiers(text: string): string {
  return text
    .replace(PHONE, (_match, boundary: string) => `${boundary}${PLACEHOLDER.phone}`)
    .replace(DNI, (_match, boundary: string) => `${boundary}${PLACEHOLDER.dni}`);
}

const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los']);
const MIN_NAME_WORD = 3;

const VARIANTS: Readonly<Record<string, string>> = {
  a: 'aáàâä',
  e: 'eéèêë',
  i: 'iíìîï',
  o: 'oóòôö',
  u: 'uúùûü',
  n: 'nñ',
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Pattern for one word that ignores accents. Case is handled by the `i` flag. */
function wordPattern(word: string): string {
  const base = word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return Array.from(base)
    .map((ch) => {
      const variants = VARIANTS[ch];
      return variants === undefined ? escapeRegex(ch) : `[${variants}]`;
    })
    .join('');
}

function namePatterns(knownNames: readonly string[]): string[] {
  const patterns = new Set<string>();
  for (const raw of knownNames) {
    const name = raw.trim();
    if (name === '') continue;
    const parts = name.split(/\s+/);
    patterns.add(parts.map(wordPattern).join('\\s+'));
    for (const word of name.split(/[\s-]+/)) {
      const plain = word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      if (plain.length >= MIN_NAME_WORD && !PARTICLES.has(plain)) patterns.add(wordPattern(word));
    }
  }
  // Longest first, so "Juan Pérez" becomes one placeholder and not two.
  return [...patterns].sort((a, b) => b.length - a.length);
}

/** Redacts the given names. One pass, so a placeholder is never scanned again. */
export function redactNames(text: string, knownNames: readonly string[]): string {
  const patterns = namePatterns(knownNames);
  if (patterns.length === 0) return text;
  // Whole words only: a captured boundary instead of a lookbehind, see the note above.
  const regex = new RegExp(
    `(^|[^\\p{L}\\p{N}])(?:${patterns.join('|')})(?![\\p{L}\\p{N}])`,
    'giu',
  );
  return text
    .normalize('NFC')
    .replace(regex, (_match, boundary: string) => `${boundary}${PLACEHOLDER.name}`);
}

export interface RedactOptions {
  /** Display names of the creator and the counterpart. */
  knownNames?: readonly string[];
}

/** Names first, then identifiers, so identifier placeholders are never rescanned. */
export function redactText(text: string, options: RedactOptions = {}): string {
  return redactIdentifiers(redactNames(text, options.knownNames ?? []));
}
