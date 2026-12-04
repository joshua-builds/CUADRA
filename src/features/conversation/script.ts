/**
 * Cuadrito's script: turns utterances into the exact words shown and spoken.
 *
 * Owner: [R]. Every word comes from src/i18n. The screen caption and the voice use the same
 * rendered text, in the same order, so the spoken version can never differ from the
 * written one (i18n-voice.md, "Audio").
 */
import { formatMoney, moneyInWords } from '@/shared/money';
import type { Note, Utterance } from './types';

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** "viernes 20 de diciembre" from "2026-12-20". Dates in words, as i18n-voice.md asks. */
export function dateInWords(isoDate: string, locale: 'es' | 'en' = 'es'): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y as number, (m as number) - 1, d as number, 12));
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-PE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
    .format(date)
    .replace(',', '');
}

/** A note's value as words. Amounts in digits; approximate values say so. */
export function renderValue(note: Note, t: Translate, locale: 'es' | 'en' = 'es'): string {
  const v = note.value;
  let text: string;
  switch (v.kind) {
    case 'money':
      text = formatMoney({ minorUnits: v.minorUnits, currency: v.currency });
      break;
    case 'quantity':
      text = `${v.amount} ${v.unit}`;
      break;
    case 'text':
      text = v.text;
      break;
    case 'date':
      text = dateInWords(v.iso, locale);
      break;
  }
  return note.approximate ? t('cuadrito.value.approx', { value: text }) : text;
}

/** "el precio: S/ 800.00". */
function renderNote(note: Note, t: Translate, locale: 'es' | 'en'): string {
  return t('cuadrito.note', { label: t(note.labelKey), value: renderValue(note, t, locale) });
}

function renderList(notes: readonly Note[], t: Translate, locale: 'es' | 'en'): string {
  const parts = notes.map((n) => renderNote(n, t, locale));
  if (parts.length <= 1) return parts.join('');
  return t('cuadrito.list', { head: parts.slice(0, -1).join(', '), last: parts[parts.length - 1] as string });
}

export function renderUtterance(u: Utterance, t: Translate, locale: 'es' | 'en' = 'es'): string {
  const vars: Record<string, string | number> = { ...(u.vars ?? {}) };
  if (u.notes) vars.items = renderList(u.notes, t, locale);
  let key = u.key;
  if (u.note) {
    vars.label = t(u.note.labelKey);
    vars.value = renderValue(u.note, t, locale);
    // Where the person commits, the amount goes in digits AND in words (ux-accessibility.md).
    if (key === 'cuadrito.summary.line' && u.note.value.kind === 'money') {
      key = 'cuadrito.summary.lineMoney';
      vars.words = moneyInWords({ minorUnits: u.note.value.minorUnits, currency: u.note.value.currency });
    }
  }
  if (typeof vars.labelKey === 'string') vars.label = t(vars.labelKey);
  return t(key, vars);
}

/** All lines as one text, the way they are spoken and shown. */
export function renderLines(lines: readonly Utterance[], t: Translate, locale: 'es' | 'en' = 'es'): string[] {
  return lines.map((u) => renderUtterance(u, t, locale));
}
