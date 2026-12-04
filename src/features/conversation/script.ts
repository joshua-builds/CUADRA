/**
 * Cuadrito's script: turns utterances into the exact words shown and spoken.
 *
 * Owner: [R]. Every word comes from src/i18n. The screen caption and the voice use the same
 * rendered text, in the same order, so the spoken version can never differ from the
 * written one (i18n-voice.md, "Audio").
 */
import { formatMoney } from '@/shared/money';
import type { Note, Utterance } from './types';

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** A note's value as words. Amounts in digits; approximate values say so. */
export function renderValue(note: Note, t: Translate): string {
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
      text = v.iso;
      break;
  }
  return note.approximate ? t('cuadrito.value.approx', { value: text }) : text;
}

/** "20 galones de pintura", or "pintura: 20 galones" when the label adds meaning. */
function renderNote(note: Note, t: Translate): string {
  return t('cuadrito.note', { label: t(note.labelKey), value: renderValue(note, t) });
}

function renderList(notes: readonly Note[], t: Translate): string {
  const parts = notes.map((n) => renderNote(n, t));
  if (parts.length <= 1) return parts.join('');
  return t('cuadrito.list', { head: parts.slice(0, -1).join(', '), last: parts[parts.length - 1] as string });
}

export function renderUtterance(u: Utterance, t: Translate): string {
  const vars: Record<string, string | number> = { ...(u.vars ?? {}) };
  if (u.notes) vars.items = renderList(u.notes, t);
  if (u.note) {
    vars.label = t(u.note.labelKey);
    vars.value = renderValue(u.note, t);
  }
  if (typeof vars.labelKey === 'string') vars.label = t(vars.labelKey);
  return t(u.key, vars);
}

/** All lines as one text, the way they are spoken and shown. */
export function renderLines(lines: readonly Utterance[], t: Translate): string[] {
  return lines.map((u) => renderUtterance(u, t));
}
