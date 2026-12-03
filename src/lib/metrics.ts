/**
 * Product metrics.
 *
 * The MVP exists to answer one question: does the counterpart confirm? Every
 * event here earns its place by feeding that funnel. Nothing else is tracked.
 *
 * No personal data, no free text, no amounts, no location. Event names and
 * enumerated properties only. See .kiro/steering/security-privacy.md.
 *
 * Owner: [A].
 */

export type MetricEvent =
  | 'record_started'
  | 'record_abandoned'
  | 'consent_given'
  | 'recording_completed'
  | 'review_corrected'
  | 'creator_confirmed'
  | 'invite_sent'
  | 'invite_opened'
  | 'counterpart_confirmed'
  | 'counterpart_declined'
  | 'invite_expired'
  | 'stage_marked_delivered'
  | 'stage_marked_paid'
  | 'agreement_disputed';

export interface MetricProps {
  /** Which step the user left from, for abandonment analysis. */
  step?: string;
  /** Bucketed, never the raw figure. */
  amountBucket?: 'lt_200' | 'lt_1k' | 'lt_5k' | 'lt_20k' | 'gte_20k';
  proofLevel?: 'confirmed' | 'signed' | 'reinforced' | 'verified';
  surface?: 'creator' | 'counterpart';
  offline?: boolean;
}

export function track(_event: MetricEvent, _props?: MetricProps): void {
  throw new Error('Not implemented: see docs/kiro-notes.md');
}