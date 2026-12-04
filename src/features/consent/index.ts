/**
 * Data-notice consent.
 *
 * Owner: [R]. Consent is recorded before any capture starts, and the exact text
 * version the user saw is stored with it. A later wording change must not be
 * able to rewrite what someone agreed to.
 *
 * The notice is available as audio. A user who cannot read the screen has not
 * given informed consent, which makes the audio a requirement rather than an
 * accessibility extra. See .kiro/steering/security-privacy.md.
 */

export interface ConsentRecord {
  /** Semantic version of the notice text, for example "2025-01-a". */
  noticeVersion: string;
  acceptedAt: number;
  /** True when the user played the audio summary at least once. */
  heardAudio: boolean;
  locale: 'es' | 'en';
}

export const CURRENT_NOTICE_VERSION = '2025-01-a';

export async function give(_record: Omit<ConsentRecord, 'acceptedAt'>): Promise<ConsentRecord> {
  throw new Error('Not implemented: .kiro/specs/consent-and-recording/tasks.md');
}

export async function hasValidConsent(_uid: string): Promise<boolean> {
  throw new Error('Not implemented: .kiro/specs/consent-and-recording/tasks.md');
}

/** Withdrawal stops future processing. It does not erase a counterpart's evidence. */
export async function withdraw(_uid: string): Promise<void> {
  throw new Error('Not implemented: .kiro/specs/consent-and-recording/tasks.md');
}