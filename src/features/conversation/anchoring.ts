/**
 * Cuadrito only writes down what the person said.
 *
 * Owner: [R]. Spec: motor-preguntas MOT-10, cuadrito-voz.
 *
 * Every note carries the quote it came from. A note is kept only when:
 *   1. the quote is really part of what the person just said, and
 *   2. the value can be read back from that quote, with the same reading the app uses.
 *
 * This runs on every engine result, whatever the engine is. A model that invents a price,
 * rounds one, or copies a number from the question is caught here, not trusted.
 */
import { normalize, parseAmount } from './parse';
import type { Note } from './types';

/** True when the note is supported by the person's own words. */
export function isAnchored(note: Note, utterance: string): boolean {
  const said = normalize(utterance);
  const quote = normalize(note.quote);
  // Whole words only: the quote "2 soles" must not match inside "12 soles".
  if (quote.length === 0 || !` ${said} `.includes(` ${quote} `)) return false;

  switch (note.value.kind) {
    case 'money': {
      const read = parseAmount(note.quote);
      return (
        read !== null &&
        read.minorUnits === note.value.minorUnits &&
        read.currency === note.value.currency
      );
    }
    case 'quantity': {
      const numbers = quote.match(/\d+(?:[.,]\d+)?/g) ?? [];
      const unit = normalize(note.value.unit);
      return (
        numbers.length === 1 &&
        Number((numbers[0] as string).replace(',', '.')) === note.value.amount &&
        unit.length > 0 &&
        quote.includes(unit)
      );
    }
    case 'text': {
      const value = normalize(note.value.text);
      return value.length > 0 && quote.includes(value);
    }
    case 'date':
      // Dates are said in many ways ("el viernes", "fin de mes"). The quote must be in the
      // person's words; the date itself is read back in the summary for confirmation.
      return /^\d{4}-\d{2}-\d{2}$/.test(note.value.iso);
  }
}

/** Splits engine notes into the ones kept and the ones dropped. */
export function keepAnchored(
  notes: readonly Note[],
  utterance: string,
): { kept: Note[]; dropped: Note[] } {
  const kept: Note[] = [];
  const dropped: Note[] = [];
  for (const note of notes) (isAnchored(note, utterance) ? kept : dropped).push(note);
  return { kept, dropped };
}
