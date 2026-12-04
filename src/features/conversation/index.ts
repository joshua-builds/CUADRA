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
import { createCatalogEngine } from './catalogEngine';
import { createConversation, type Conversation, type ConversationDeps } from './controller';
import type { ConversationEngine } from './engine';
import type { Translate } from './script';

export * from './types';
export { MAX_QUESTIONS, type ConversationEngine, type EngineInput, type EngineTurn } from './engine';
export { initialState, step, type ConversationEvent, type ConversationState, type Effect } from './machine';
export { createConversation, type Conversation, type ConversationDeps } from './controller';
export { dateInWords, renderLines, renderUtterance, renderValue } from './script';
export * as adapters from './adapters';
export { createCatalogEngine, type CatalogEngine } from './catalogEngine';
export { checkForbidden } from './forbidden';
export { notesToDraft, type Draft } from './draft';

export interface VoiceConversationOptions {
  db: Firestore;
  uid: string;
  locale: 'es' | 'en';
  t: Translate;
  /** Defaults to the catalog engine (Rogger's catalog, classifier and question rules). */
  engine?: ConversationEngine;
  /**
   * Defaults to the browser's recognition (decision D4 for the demo). In Chrome the audio
   * goes to Google's servers; the spoken notice says so. recorderStt is ready for Gemini.
   */
  stt?: SpeechToText;
  onDraft?: ConversationDeps['onDraft'];
}

export function createVoiceConversation(options: VoiceConversationOptions): Conversation {
  const lang = options.locale === 'en' ? 'en-US' : 'es-PE';
  return createConversation({
    stt: options.stt ?? webSpeechStt(lang),
    tts: synthesisTts(lang),
    mic: browserMicrophone(),
    engine: options.engine ?? createCatalogEngine(),
    locale: options.locale,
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
