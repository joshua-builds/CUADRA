/**
 * Types of the "Habla con Cuadrito" conversation.
 *
 * Owner: [R]. Spec: .kiro/specs/cuadrito-voz/.
 *
 * The conversation never holds user-facing text. Cuadrito's lines are i18n keys plus
 * values, rendered by script.ts, so the words on screen and the words spoken come from the
 * same place (VOZ-9.2, i18n-voice.md).
 */
import type { Currency } from '@/shared/types';

/** What the screen shows and what the microphone is doing. One at a time. */
export type Mode =
  /** First screen. Nothing is requested, nothing plays. */
  | 'welcome'
  /** The spoken data notice is playing, or shown as text when there is no voice. */
  | 'notice'
  /** Microphone open. */
  | 'listening'
  /** Cuadrito is working on what was said. */
  | 'processing'
  /** Cuadrito is talking. The microphone is closed. */
  | 'speaking'
  /** Stopped by the person, or waiting for a choice after a long silence. */
  | 'paused'
  /** Large text and quick replies. Same conversation, no microphone. */
  | 'text';

/** Where the conversation is, independent of who is talking. */
export type Stage = 'intro' | 'asking' | 'confirming' | 'summary' | 'done' | 'rejected';

export type NoteValue =
  | { kind: 'text'; text: string }
  | { kind: 'money'; minorUnits: number; currency: Currency }
  | { kind: 'quantity'; amount: number; unit: string }
  | { kind: 'date'; iso: string };

/**
 * Something Cuadrito wrote down. `quote` is the exact piece of what the person said that
 * the value comes from. A note without a quote that is really in the person's words is
 * dropped (anchoring.ts): Cuadrito only writes down what the person said.
 */
export interface Note {
  field: string;
  /** i18n key of the field name, for example `cuadrito.field.amount`. */
  labelKey: string;
  value: NoteValue;
  quote: string;
  /** "como 800", "unas 20". Kept, and said as approximate in the summary. */
  approximate?: boolean;
  /** Slang such as "lucas". Read back and confirmed before it is kept. */
  needsConfirmation?: boolean;
}

export interface QuickReply {
  /** i18n key of the button label. */
  labelKey: string;
  /** What is processed when the button is tapped, as if the person had said it. */
  answer: string;
}

/** One short question from the engine. It never carries a value of its own. */
export interface Question {
  id: string;
  field: string;
  /** i18n key of the question. */
  key: string;
  quickReplies: readonly QuickReply[];
}

export interface MissingField {
  field: string;
  labelKey: string;
}

/** A line Cuadrito says. Rendered by script.ts. */
export interface Utterance {
  key: string;
  vars?: Record<string, string | number>;
  /** Notes to list inside the line ("Ya anoté 20 galones de pintura"). */
  notes?: readonly Note[];
  /** A single note shown as "label: value". */
  note?: Note;
}

export type ConsentChannel = 'audio' | 'text';

export type InputChannel = 'voice' | 'text';

/** Why the conversation fell back to text. */
export type TextReason = 'mic_denied' | 'stt_unavailable' | 'stt_error' | 'chosen' | 'ai_failed';
