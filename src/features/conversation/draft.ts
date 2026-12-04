/**
 * From what Cuadrito wrote down to the terms that get sealed.
 *
 * Owner: [R]. The seal (computeContentHash, Rogger's) covers the six fields of DraftTerms.
 * Everything the constancia shows must be inside the seal, otherwise a field could change
 * without the seal noticing. So the catalog fields that have no slot in DraftTerms
 * (`termsKey: null`, for example "quién pone los materiales") are folded into `includes`
 * as "label: what the person said". This is the "folding" option the catalog leaves open;
 * the alternative is new fields in types.ts and the rules (decision for Joshua).
 *
 * Nothing is shortened or rewritten. A value that does not fit the schema is reported, so
 * the screen asks the person to say it shorter; it is never cut silently.
 */
import { CATALOG, FALLBACK_CATEGORY_ID, type CategoryId } from '@/features/catalog';
import { draftTermsSchema } from '@/shared/schemas';
import type { DraftTerms } from '@/shared/types';
import { fieldLabelKey } from './catalogEngine';
import type { Translate } from './script';
import { renderValue } from './script';
import type { Note } from './types';

export interface Draft {
  terms: DraftTerms;
  /** Fields whose value is too long for the schema. The screen asks to say them shorter. */
  tooLong: readonly string[];
  /** The draft was built by hand after the AI failed: "no verificado". */
  unverified: boolean;
}

const textOf = (n: Note | undefined): string | null => (n && n.value.kind === 'text' ? n.value.text.trim() : null);

/**
 * Labels are rendered in Spanish on purpose: Spanish is the legal language of the record
 * (i18n-voice.md), and the seal must not depend on the language of the screen.
 */
export function notesToDraft(
  notes: Readonly<Record<string, Note>>,
  options: { category: CategoryId | null; tEs: Translate; unverified?: boolean },
): Draft {
  const category = options.category ?? FALLBACK_CATEGORY_ID;
  const fields = CATALOG[category].fields;
  const amountNote = notes.monto_total;
  const dateNote = notes.plazo;

  const includes: string[] = [];
  const excludes: string[] = [];
  const fromIncludes = textOf(notes.incluye);
  if (fromIncludes) includes.push(fromIncludes);
  const fromExcludes = textOf(notes.excluye);
  if (fromExcludes) excludes.push(fromExcludes);

  for (const field of fields) {
    if (field.termsKey !== null) continue;
    const note = notes[field.id];
    if (!note) continue;
    includes.push(`${options.tEs(fieldLabelKey(field.id))}: ${renderValue(note, options.tEs, 'es')}`);
  }

  const terms: DraftTerms = {
    what: textOf(notes.alcance) ?? '',
    amount:
      amountNote && amountNote.value.kind === 'money'
        ? { minorUnits: amountNote.value.minorUnits, currency: amountNote.value.currency }
        : null,
    deadline: dateNote && dateNote.value.kind === 'date' ? dateNote.value.iso : null,
    includes,
    excludes,
    place: textOf(notes.lugar),
  };

  const parsed = draftTermsSchema.safeParse(terms);
  const tooLong = parsed.success
    ? []
    : [...new Set(parsed.error.issues.filter((i) => i.code === 'too_big').map((i) => String(i.path[0])))];
  return { terms, tooLong, unverified: options.unverified ?? false };
}
