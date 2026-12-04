/**
 * Data-notice consent.
 *
 * Owner: [R]. Spec: .kiro/specs/cuadrito-voz/ (VOZ-2) and seguridad-flujo-voz (SEG-7).
 *
 * Consent is recorded before any capture starts, with the exact version of the notice the
 * person heard. A later change of wording must not be able to rewrite what someone agreed
 * to: the record is create-only in the rules, and the notice text is pinned to its version
 * by a test.
 *
 * One tap, after the notice was spoken to the end, counts as acceptance. When the phone
 * has no voice, the notice is shown as large text with one button, and the record says
 * that it was read and not heard (`channel: 'text'`, `heard: false`).
 *
 * Every function takes its Firestore handle and uid, so the same code runs against the
 * emulator in tests/rules/consent-client.test.ts.
 */
import { collection, doc, getDoc, serverTimestamp, setDoc, type Firestore } from 'firebase/firestore';
import type { ConsentChannel } from '@/features/conversation/types';

/** Bump this whenever the notice text changes, in any language. */
export const CURRENT_NOTICE_VERSION = 'cuadrito-2026-12-b';

/** The i18n key of the spoken notice. */
export const NOTICE_KEY = 'cuadrito.notice';

/**
 * The notice text of each version, as it was heard. A test compares this with src/i18n, so
 * changing the words without changing the version fails the build. Old versions stay, so a
 * consent given under them still reads back as what the person heard.
 *
 *   a: said the voice goes to "an artificial intelligence".
 *   b: the demo uses the browser's speech recognition, so it says the browser sends the voice
 *      to an internet service, and that in Chrome the service belongs to Google (decision D4).
 */
export const NOTICE_TEXT_BY_VERSION: Readonly<Record<string, { es: string; en: string }>> = {
  'cuadrito-2026-12-b': {
    es: 'Te voy a escuchar para armar tu acuerdo. Para entender tu voz, tu navegador la envía a un servicio de internet. En Chrome, ese servicio es de Google. Puedes parar cuando quieras.',
    en: 'I will listen to you to put your agreement together. To understand your voice, your browser sends it to an internet service. In Chrome, that service belongs to Google. You can stop whenever you want.',
  },
  'cuadrito-2026-12-a': {
    es: 'Te voy a escuchar para armar tu acuerdo. Tu voz se envía a una inteligencia artificial para entenderla. Puedes parar cuando quieras.',
    en: 'I will listen to you to put your agreement together. Your voice is sent to an artificial intelligence so it can be understood. You can stop whenever you want.',
  },
};

export interface ConsentInput {
  noticeVersion: string;
  channel: ConsentChannel;
  /** True only when the spoken notice played to the end. */
  heard: boolean;
  locale: 'es' | 'en';
}

export interface ConsentContext {
  db: Firestore;
  uid: string;
}

export class ConsentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConsentError';
  }
}

/** The same check the rules make. A spoken notice counts only when heard to the end. */
export function isAcceptable(input: ConsentInput): boolean {
  if (!(input.noticeVersion in NOTICE_TEXT_BY_VERSION)) return false;
  if (input.channel === 'audio') return input.heard;
  return input.channel === 'text';
}

/** Stores the consent and returns its id. Create-only: it can never be edited. */
export async function give(ctx: ConsentContext, input: ConsentInput): Promise<string> {
  if (!isAcceptable(input)) throw new ConsentError('The notice was not heard to the end.');
  const ref = doc(collection(ctx.db, 'users', ctx.uid, 'consents'));
  await setDoc(ref, {
    noticeVersion: input.noticeVersion,
    channel: input.channel,
    heard: input.heard,
    locale: input.locale,
    acceptedAt: serverTimestamp(),
  });
  return ref.id;
}

/** True when the consent exists, belongs to this user and is for a known notice. */
export async function hasValidConsent(ctx: ConsentContext, consentId: string): Promise<boolean> {
  const snap = await getDoc(doc(ctx.db, 'users', ctx.uid, 'consents', consentId));
  const data = snap.data();
  if (!data) return false;
  return isAcceptable({
    noticeVersion: String(data.noticeVersion),
    channel: data.channel as ConsentChannel,
    heard: data.heard === true,
    locale: data.locale === 'en' ? 'en' : 'es',
  });
}

/**
 * Withdrawal stops future processing. It does not erase a counterpart's evidence, and the
 * notice says so. Not built: consents are create-only, so withdrawal needs its own record,
 * and erasure against an immutable record is open decision D7, for a lawyer to decide.
 */
export async function withdraw(_ctx: ConsentContext): Promise<void> {
  throw new Error('Not implemented: open decision D7 (docs/discovery/06-decisiones-abiertas.md).');
}
