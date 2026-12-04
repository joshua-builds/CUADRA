/**
 * Text normalisation for the classifier.
 *
 * Owner: [R]. Pure. No regex lookbehind: Safari before 16.4 fails to parse it.
 */

/**
 * Lowercase, no accents, no punctuation, single spaces. "¡Pintar, LÁTEX!" becomes
 * "pintar latex". Accents are removed after splitting each letter from its mark, so
 * "ñ" becomes "n" and "ü" becomes "u". Digits are kept as they are.
 */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The words of a text after normalising it. Empty for an empty or punctuation-only text. */
export function tokenize(text: string): string[] {
  const normalized = normalize(text);
  return normalized === '' ? [] : normalized.split(' ');
}
