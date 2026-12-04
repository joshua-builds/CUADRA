/**
 * "Habla con Cuadrito": the voice conversation that turns what the person says into a
 * draft agreement.
 *
 * Owner: [R]. Spec: .kiro/specs/cuadrito-voz/. Screens reach this through
 * src/features/api, never directly.
 *
 * `createVoiceConversation` wires the real browser adapters. The question engine is passed
 * in: it is the spec motor-preguntas and is not built yet.
 */
import { give, CURRENT_NOTICE_VERSION } from '@/features/consent';
import type { Firestore } from 'firebase/firestore';
import { browserMicrophone, synthesisTts, webSpeechStt, type SpeechToText } from './adapters';
import { createConversation, type Conversation, type ConversationDeps } from './controller';
import type { ConversationEngine } from './engine';
import type { Translate } from './script';

export * from './types';
export { MAX_QUESTIONS, type ConversationEngine, type EngineInput, type EngineTurn } from './engine';
export { initialState, step, type ConversationEvent, type ConversationState, type Effect } from './machine';
export { createConversation, type Conversation, type ConversationDeps } from './controller';
export { renderLines, renderUtterance, renderValue } from './script';
export * as adapters from './adapters';

export interface VoiceConversationOptions {
  db: Firestore;
  uid: string;
  locale: 'es' | 'en';
  t: Translate;
  engine: ConversationEngine;
  /** Defaults to the browser's recognition. Pass recorderStt to use an AI transcriber (D4). */
  stt?: SpeechToText;
  onDraft?: ConversationDeps['onDraft'];
}

export function createVoiceConversation(options: VoiceConversationOptions): Conversation {
  const lang = options.locale === 'en' ? 'en-US' : 'es-PE';
  return createConversation({
    stt: options.stt ?? webSpeechStt(lang),
    tts: synthesisTts(lang),
    mic: browserMicrophone(),
    engine: options.engine,
    t: options.t,
    recordConsent: async ({ channel, heard }) => {
      await give(
        { db: options.db, uid: options.uid },
        { noticeVersion: CURRENT_NOTICE_VERSION, channel, heard, locale: options.locale },
      );
    },
    ...(options.onDraft ? { onDraft: options.onDraft } : {}),
  });
}
